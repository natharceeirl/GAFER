import { Logger } from '@nestjs/common';
import PDFKit from 'pdfkit';
import { PDFDocument } from 'pdf-lib';
import {
  TIPOS_ANEXO_INSUMO,
  type DatosInformePdf,
  type LectorAnexosPort,
  type PdfRendererPort,
  type TipoAnexoInsumo,
} from '@gafer/api';
import { lineaIndiceCertificado, type EstadoAnexoCertificado } from './anexo-certificado';

/**
 * Tope por defecto de la suma de los anexos de un PDF: 40 MB. Se cambia con `PDF_ANEXOS_MAX_MB`.
 * Cada lectura pide como máximo lo que queda del tope, así que el worker nunca retiene más que eso en anexos.
 */
export const LIMITE_ANEXOS_MB_POR_DEFECTO = 40;

export function limiteAnexosBytes(valor = process.env.PDF_ANEXOS_MAX_MB): number {
  const mb = Number(valor);
  return (Number.isFinite(mb) && mb > 0 ? mb : LIMITE_ANEXOS_MB_POR_DEFECTO) * 1024 * 1024;
}

/** Estado de cada documento de la biblioteca de anexos en el índice. */
type EstadoAnexo =
  | { estado: 'ADJUNTO'; paginas: number }
  | { estado: 'NO_REGISTRADO' }
  /** Spec §9: el Administrador o el Supervisor no lo eligió para este informe. */
  | { estado: 'NO_INCLUIDO' }
  | { estado: 'NO_DISPONIBLE' }
  | { estado: 'OMITIDO' };

interface FilaIndice {
  producto: string;
  registroDigesa: string;
  estados: Record<TipoAnexoInsumo, EstadoAnexo>;
}

/**
 * PDF completo del documento (GAF-50, decisión C14): el informe, luego un índice de anexos y al final los anexos de
 * los insumos consumidos en el servicio, en orden: por insumo, ficha técnica, hoja MSDS y resolución DIGESA.
 *
 * Un anexo que no existe en el almacenamiento, que no es un PDF legible (o está cifrado) o que no cabe en el tope total
 * no frena el informe: queda marcado en el índice y se registra en el log. Un error del almacenamiento distinto de
 * "no existe" sí se propaga: el PDF emitido es inmutable (GAF-56) y la cola reintenta, en vez de congelar un informe
 * sin anexos por una caída pasajera. La huella SHA-256 la calcula el caso de uso sobre los bytes que devuelve este
 * renderizador, es decir, sobre el PDF ya unido.
 */
export class InformeConAnexosRenderer implements PdfRendererPort {
  private readonly logger = new Logger(InformeConAnexosRenderer.name);

  constructor(
    private readonly informe: PdfRendererPort,
    private readonly lector: LectorAnexosPort,
    private readonly limiteBytes = limiteAnexosBytes(),
  ) {}

  async renderizar(datos: DatosInformePdf): Promise<Buffer> {
    const final = await PDFDocument.load(await this.informe.renderizar(datos), { updateMetadata: false });
    const paginasInforme = final.getPageCount();
    // El certificado va primero, seguido de la licencia y los anexos de insumos.
    const certificado = await this.adjuntarCertificado(final, datos);
    const restante = this.limiteBytes - certificado.bytes;
    const claveLicencia = datos.anexos.resolucionSanitariaKey;
    const licencia = claveLicencia ? await this.adjuntarArchivo(final, datos, claveLicencia, restante) : null;
    const filas = await this.adjuntar(final, datos, restante - (licencia?.bytes ?? 0));

    const indice = await PDFDocument.load(await renderizarIndice(datos, filas, this.limiteBytes, certificado.estado, licencia?.estado));
    const paginasIndice = await final.copyPages(indice, indice.getPageIndices());
    paginasIndice.forEach((pagina, i) => final.insertPage(paginasInforme + i, pagina));

    return Buffer.from(await final.save());
  }

  /** Adjunta el PDF emitido del certificado de saneamiento del informe; devuelve su estado y los bytes usados del tope. */
  private async adjuntarCertificado(final: PDFDocument, datos: DatosInformePdf): Promise<{ estado: EstadoAnexoCertificado; bytes: number }> {
    const clave = datos.certificadoAnexo?.storageKey;
    if (!datos.certificadoAnexo) return { estado: { estado: 'PENDIENTE' }, bytes: 0 };
    if (!clave) return { estado: { estado: 'SIN_PDF' }, bytes: 0 };
    return this.adjuntarArchivo(final, datos, clave, this.limiteBytes);
  }

  private async adjuntarArchivo(
    final: PDFDocument,
    datos: DatosInformePdf,
    clave: string,
    restante: number,
  ): Promise<{ estado: Exclude<EstadoAnexo, { estado: 'NO_REGISTRADO' } | { estado: 'NO_INCLUIDO' }>; bytes: number }> {
    const lectura = await this.lector.leer(clave, restante);
    if (lectura.estado === 'NO_EXISTE') {
      this.avisar(datos, clave, 'no existe en el almacenamiento');
      return { estado: { estado: 'NO_DISPONIBLE' }, bytes: 0 };
    }
    if (lectura.estado === 'EXCEDE_LIMITE') {
      this.avisar(datos, clave, `no cabe en el tope total de anexos (${formatoMb(this.limiteBytes)} MB)`);
      return { estado: { estado: 'OMITIDO' }, bytes: 0 };
    }
    const paginas = await copiarHojas(final, lectura.contenido);
    if (paginas === null) {
      this.avisar(datos, clave, 'no es un PDF legible');
      return { estado: { estado: 'NO_DISPONIBLE' }, bytes: 0 };
    }
    return { estado: { estado: 'ADJUNTO', paginas }, bytes: lectura.contenido.length };
  }

  /** Lee los anexos de insumos en orden y devuelve su estado para el índice. */
  private async adjuntar(final: PDFDocument, datos: DatosInformePdf, tope: number): Promise<FilaIndice[]> {
    let restante = tope;
    const filas: FilaIndice[] = [];
    for (const insumo of datos.anexos.conInspeccion ? datos.anexos.insumos : []) {
      const estados = {} as Record<TipoAnexoInsumo, EstadoAnexo>;
      for (const tipo of TIPOS_ANEXO_INSUMO) {
        const clave = insumo.claves[tipo];
        if (!clave) {
          estados[tipo] = { estado: 'NO_REGISTRADO' };
          continue;
        }
        if (insumo.excluidos?.includes(tipo)) {
          estados[tipo] = { estado: 'NO_INCLUIDO' };
          continue;
        }
        const archivo = await this.adjuntarArchivo(final, datos, clave, restante);
        restante -= archivo.bytes;
        estados[tipo] = archivo.estado;
      }
      filas.push({ producto: insumo.producto, registroDigesa: insumo.registroDigesa, estados });
    }
    return filas;
  }

  private avisar(datos: DatosInformePdf, clave: string, motivo: string): void {
    this.logger.warn(`Documento ${datos.documento.codigo}: el anexo ${clave} ${motivo}; se marca en el índice y se omite`);
  }
}

/** Agrega al final todas las hojas del anexo. `null` si no se puede leer como PDF (dañado, cifrado o sin hojas). */
async function copiarHojas(final: PDFDocument, contenido: Buffer): Promise<number | null> {
  try {
    const anexo = await PDFDocument.load(contenido);
    if (anexo.getPageCount() === 0) return null;
    const hojas = await final.copyPages(anexo, anexo.getPageIndices());
    hojas.forEach((hoja) => final.addPage(hoja));
    return hojas.length;
  } catch {
    return null;
  }
}

function formatoMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return Number.isInteger(mb) ? String(mb) : mb.toFixed(1);
}

// ---------------------------------------------------------------------------
// Índice de anexos (pdfkit, mismo estilo que el informe)
// ---------------------------------------------------------------------------

type Doc = InstanceType<typeof PDFKit>;

const MARGEN = 50;
const ANCHO_UTIL = 595.28 - MARGEN * 2;
const BAJO_MARGEN = 842 - MARGEN - 20;
const COLOR_TEXTO = '#1f2933';
const COLOR_SUAVE = '#6b7280';
const COLOR_LINEA = '#9aa5b1';
const COLOR_FONDO = '#eef1f4';

const COLUMNAS: Array<{ titulo: string; ancho: number }> = [
  { titulo: 'Insumo', ancho: 0.34 },
  { titulo: 'Ficha técnica', ancho: 0.22 },
  { titulo: 'Hoja MSDS', ancho: 0.22 },
  { titulo: 'Resolución DIGESA', ancho: 0.22 },
];

function textoEstado(e: EstadoAnexo): string {
  switch (e.estado) {
    case 'ADJUNTO':
      return `Adjunto (${e.paginas} ${e.paginas === 1 ? 'pág.' : 'págs.'})`;
    case 'NO_REGISTRADO':
      return 'No registrado';
    case 'NO_INCLUIDO':
      return 'No incluido';
    case 'NO_DISPONIBLE':
      return 'No disponible';
    case 'OMITIDO':
      return 'Omitido (límite)';
  }
}

function renderizarIndice(
  datos: DatosInformePdf,
  filas: FilaIndice[],
  limiteBytes: number,
  certificado: EstadoAnexoCertificado,
  licencia: EstadoAnexo | undefined,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFKit({ size: 'A4', margins: { top: MARGEN, bottom: MARGEN + 20, left: MARGEN, right: MARGEN }, bufferPages: true });
    const partes: Buffer[] = [];
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    try {
      dibujarIndice(doc, datos, filas, limiteBytes, certificado, licencia);
      pieDePagina(doc, datos.documento.codigo);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function dibujarIndice(
  doc: Doc,
  datos: DatosInformePdf,
  filas: FilaIndice[],
  limiteBytes: number,
  certificado: EstadoAnexoCertificado,
  licencia: EstadoAnexo | undefined,
): void {
  doc.font('Helvetica-Bold').fontSize(15).fillColor(COLOR_TEXTO).text('ÍNDICE DE ANEXOS', MARGEN, MARGEN, { width: ANCHO_UTIL, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(10.5).text(`N° ${datos.documento.codigo}`, MARGEN, doc.y + 2, { width: ANCHO_UTIL, align: 'center' });
  doc.moveDown(1.2);

  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO);
  doc.text(lineaIndiceCertificado(datos, certificado), MARGEN, doc.y, { width: ANCHO_UTIL });
  if (licencia) {
    doc.text(`Resolución de licencia: ${textoEstado(licencia)}`, MARGEN, doc.y, { width: ANCHO_UTIL });
  }
  doc.moveDown(0.8);

  const nota = (texto: string) => doc.font('Helvetica-Oblique').fontSize(9).fillColor(COLOR_SUAVE).text(texto, MARGEN, doc.y, { width: ANCHO_UTIL });

  if (!datos.anexos.conInspeccion) {
    nota('Este documento no está vinculado a una inspección: no hay insumos consumidos registrados, por lo que no se adjuntan fichas técnicas, hojas MSDS ni resoluciones DIGESA.');
    return;
  }
  if (filas.length === 0) {
    nota('La inspección vinculada no registró insumos consumidos: no hay anexos de insumos que adjuntar.');
    return;
  }

  const hayNoIncluidos = filas.some((f) => Object.values(f.estados).some((e) => e.estado === 'NO_INCLUIDO'));
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO);
  doc.text(
    `A continuación se adjuntan, en este orden, la ficha técnica, la hoja de seguridad (MSDS) y la resolución DIGESA de cada insumo consumido en el servicio, tal como estaban registradas al cierre de la inspección${hayNoIncluidos ? ', salvo las que no se eligieron para este informe' : ''}.`,
    MARGEN,
    doc.y,
    { width: ANCHO_UTIL },
  );
  doc.moveDown(0.8);
  tabla(
    doc,
    filas.map((f) => [`${f.producto}\n${f.registroDigesa}`, ...TIPOS_ANEXO_INSUMO.map((tipo) => textoEstado(f.estados[tipo]))]),
  );
  doc.moveDown(0.8);
  nota(
    `Estados: no registrado = el insumo no tiene ese archivo en el catálogo;${hayNoIncluidos ? ' no incluido = el Administrador o el Supervisor no lo eligió para este informe;' : ''} no disponible = el archivo no se encontró o no es un PDF legible; omitido = los anexos superan el tope total de ${formatoMb(limiteBytes)} MB por documento. Cada anexo conserva su paginación original.`,
  );
}

function tabla(doc: Doc, filas: string[][]): void {
  const anchos = COLUMNAS.map((c) => c.ancho * ANCHO_UTIL);
  const cabecera = () => {
    const y = doc.y;
    doc.save().rect(MARGEN, y, ANCHO_UTIL, 15).fill(COLOR_FONDO).restore();
    let x = MARGEN;
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLOR_TEXTO);
    COLUMNAS.forEach((c, i) => {
      doc.text(c.titulo, x + 3, y + 4, { width: anchos[i] - 6, lineBreak: false });
      x += anchos[i];
    });
    doc.y = y + 15;
  };
  cabecera();
  doc.font('Helvetica').fontSize(8);
  for (const fila of filas) {
    const alto = Math.max(...fila.map((celda, i) => doc.heightOfString(celda, { width: anchos[i] - 6 }))) + 6;
    if (doc.y + alto > BAJO_MARGEN) {
      doc.addPage();
      cabecera();
      doc.font('Helvetica').fontSize(8);
    }
    const y = doc.y;
    let x = MARGEN;
    doc.fillColor(COLOR_TEXTO);
    fila.forEach((celda, i) => {
      doc.text(celda, x + 3, y + 3, { width: anchos[i] - 6 });
      x += anchos[i];
    });
    doc.save().moveTo(MARGEN, y + alto).lineTo(MARGEN + ANCHO_UTIL, y + alto).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
}

function pieDePagina(doc: Doc, codigo: string): void {
  const rango = doc.bufferedPageRange();
  for (let i = 0; i < rango.count; i++) {
    doc.switchToPage(rango.start + i);
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_SUAVE);
    doc.text(codigo, MARGEN, 842 - 40, { width: ANCHO_UTIL / 2, align: 'left', lineBreak: false });
    doc.text(`Índice de anexos · hoja ${i + 1} de ${rango.count}`, MARGEN + ANCHO_UTIL / 2, 842 - 40, { width: ANCHO_UTIL / 2, align: 'right', lineBreak: false });
    doc.page.margins.bottom = margenInferior;
  }
}
