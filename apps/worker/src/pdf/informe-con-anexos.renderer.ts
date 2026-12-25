import { Logger } from '@nestjs/common';
import PDFKit from 'pdfkit';
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import {
  TIPOS_ANEXO_INSUMO,
  type DatosInformePdf,
  type LectorAnexosPort,
  type PdfRendererPort,
  type TipoAnexoInsumo,
} from '@gafer/api';
import { lineaIndiceCertificado, type EstadoAnexoCertificado } from './anexo-certificado';
import type { PaginacionInforme } from './pdfkit-informe.renderer';

/** El informe que se une con los anexos: su "Página X de Y" debe contar también las hojas que se agregan después. */
export interface RendererInformePaginable {
  renderizar(datos: DatosInformePdf, paginacion?: PaginacionInforme): Promise<Buffer>;
}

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
 *
 * Numeración (spec §6.1, "Página X de Y"): Y es el total del PDF unido. Los anexos se leen primero, así se conoce
 * cuántas hojas suman el índice y los anexos antes de dibujar el informe (una sola vez). Cada hoja de anexo recibe su
 * número en una franja que se agrega bajo la hoja: no se tapa, mueve ni escala su contenido original.
 */
export class InformeConAnexosRenderer implements PdfRendererPort {
  private readonly logger = new Logger(InformeConAnexosRenderer.name);

  constructor(
    private readonly informe: RendererInformePaginable,
    private readonly lector: LectorAnexosPort,
    private readonly limiteBytes = limiteAnexosBytes(),
  ) {}

  async renderizar(datos: DatosInformePdf): Promise<Buffer> {
    // Los anexos se juntan aparte: el certificado va primero, seguido de la licencia y los anexos de insumos.
    const anexos = await PDFDocument.create({ updateMetadata: false });
    const certificado = await this.adjuntarCertificado(anexos, datos);
    const restante = this.limiteBytes - certificado.bytes;
    const claveLicencia = datos.anexos.resolucionSanitariaKey;
    const licencia = claveLicencia ? await this.adjuntarArchivo(anexos, datos, claveLicencia, restante) : null;
    const filas = await this.adjuntar(anexos, datos, restante - (licencia?.bytes ?? 0));
    const paginasAnexos = anexos.getPageCount();

    // El índice se dibuja una vez para saber cuántas hojas ocupa (su numeración no cambia su largo) y otra ya numerado.
    const dibujarIndice = (numeracion?: NumeracionIndice) =>
      renderizarIndice(datos, filas, this.limiteBytes, certificado.estado, licencia?.estado, numeracion);
    const paginasIndice = (await PDFDocument.load(await dibujarIndice())).getPageCount();

    const final = await PDFDocument.load(
      await this.informe.renderizar(datos, { paginasPosteriores: paginasIndice + paginasAnexos }),
      { updateMetadata: false },
    );
    const paginasInforme = final.getPageCount();
    const total = paginasInforme + paginasIndice + paginasAnexos;

    const indice = await PDFDocument.load(await dibujarIndice({ primera: paginasInforme + 1, total }));
    (await final.copyPages(indice, indice.getPageIndices())).forEach((hoja) => final.addPage(hoja));

    const fuente = await final.embedFont(StandardFonts.Helvetica);
    const hojasAnexos = await final.copyPages(anexos, anexos.getPageIndices());
    hojasAnexos.forEach((hoja, i) => {
      final.addPage(hoja);
      numerarHojaAnexo(hoja, `${datos.documento.codigo} · Página ${paginasInforme + paginasIndice + i + 1} de ${total}`, fuente);
    });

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

/** Alto de la franja que se agrega bajo cada hoja de anexo para su número, en puntos. */
const FRANJA_NUMERACION = 18;
const TAMANO_NUMERACION = 7.5;

/**
 * Escribe la numeración en una franja nueva bajo el borde inferior visible de la hoja de anexo: se amplía la caja de la
 * hoja hacia ese lado (según su giro) y el texto va ahí, alineado a la derecha. El contenido original no se tapa, no
 * se mueve ni se escala.
 */
function numerarHojaAnexo(hoja: PDFPage, texto: string, fuente: PDFFont): void {
  const f = FRANJA_NUMERACION;
  const visible = hoja.getCropBox();
  const giro = (((hoja.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  const ancho = fuente.widthOfTextAtSize(texto, TAMANO_NUMERACION);
  const { x, y, width: w, height: h } = visible;
  const sangria = 12;
  const base = 6;
  // Caja ampliada por el lado que se ve abajo, y origen y giro del texto para que se lea horizontal en pantalla.
  const segunGiro = {
    0: { caja: [x, y - f, w, h + f], texto: { x: x + w - sangria - ancho, y: y - f + base, giro: 0 } },
    90: { caja: [x, y, w + f, h], texto: { x: x + w + f - base, y: y + h - sangria - ancho, giro: 90 } },
    180: { caja: [x, y, w, h + f], texto: { x: x + sangria + ancho, y: y + h + f - base, giro: 180 } },
    270: { caja: [x - f, y, w + f, h], texto: { x: x - f + base, y: y + sangria + ancho, giro: 270 } },
  }[giro] ?? { caja: [x, y - f, w, h + f], texto: { x: x + w - sangria - ancho, y: y - f + base, giro: 0 } };

  const [cx, cy, cw, ch] = segunGiro.caja;
  const media = hoja.getMediaBox();
  const mx = Math.min(media.x, cx);
  const my = Math.min(media.y, cy);
  hoja.setMediaBox(mx, my, Math.max(media.x + media.width, cx + cw) - mx, Math.max(media.y + media.height, cy + ch) - my);
  hoja.setCropBox(cx, cy, cw, ch);
  hoja.drawText(texto, {
    x: segunGiro.texto.x,
    y: segunGiro.texto.y,
    size: TAMANO_NUMERACION,
    font: fuente,
    color: rgb(0.42, 0.45, 0.5),
    rotate: degrees(segunGiro.texto.giro),
  });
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

/** Número de la primera hoja del índice dentro del PDF unido y total de hojas; sin ella, el índice va sin numerar. */
interface NumeracionIndice {
  primera: number;
  total: number;
}

function renderizarIndice(
  datos: DatosInformePdf,
  filas: FilaIndice[],
  limiteBytes: number,
  certificado: EstadoAnexoCertificado,
  licencia: EstadoAnexo | undefined,
  numeracion?: NumeracionIndice,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFKit({ size: 'A4', margins: { top: MARGEN, bottom: MARGEN + 20, left: MARGEN, right: MARGEN }, bufferPages: true });
    const partes: Buffer[] = [];
    doc.on('data', (p: Buffer) => partes.push(p));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    try {
      dibujarIndice(doc, datos, filas, limiteBytes, certificado, licencia);
      pieDePagina(doc, datos.documento.codigo, numeracion);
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
    `Estados: no registrado = el insumo no tiene ese archivo en el catálogo;${hayNoIncluidos ? ' no incluido = el Administrador o el Supervisor no lo eligió para este informe;' : ''} no disponible = el archivo no se encontró o no es un PDF legible; omitido = los anexos superan el tope total de ${formatoMb(limiteBytes)} MB por documento. Cada anexo conserva su contenido y paginación originales; el número de hoja de este documento se agrega en una franja bajo cada hoja.`,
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

function pieDePagina(doc: Doc, codigo: string, numeracion: NumeracionIndice | undefined): void {
  const rango = doc.bufferedPageRange();
  for (let i = 0; i < rango.count; i++) {
    doc.switchToPage(rango.start + i);
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_SUAVE);
    doc.text(codigo, MARGEN, 842 - 40, { width: ANCHO_UTIL / 2, align: 'left', lineBreak: false });
    const pagina = numeracion ? ` · Página ${numeracion.primera + i} de ${numeracion.total}` : '';
    doc.text(`Índice de anexos${pagina}`, MARGEN + ANCHO_UTIL / 2, 842 - 40, { width: ANCHO_UTIL / 2, align: 'right', lineBreak: false });
    doc.page.margins.bottom = margenInferior;
  }
}
