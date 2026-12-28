import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { DatosInformePdf } from '@gafer/api';
import { abrirLogo, cargarLogoGafer, dibujarLogo, type LogoAbierto } from './logo-gafer';
import { NOMBRES_TIPO_SERVICIO, TITULO_CERTIFICADO_SANEAMIENTO, type CertificadoSaneamiento, type ProductoCertificado } from '@gafer/contracts';

type Doc = InstanceType<typeof PDFDocument>;

const ANCHO_HOJA = 595.28;
const ALTO_HOJA = 841.89;
const MARGEN = 56;
const ANCHO_UTIL = ANCHO_HOJA - MARGEN * 2;
const COLOR_TEXTO = '#1f2933';
const COLOR_SUAVE = '#5f6b7a';
const COLOR_LINEA = '#9aa5b1';
const COLOR_FONDO = '#eef1f4';
const COLOR_MARCO = '#1f3a5f';
const NO_CONFIGURADO = 'No configurado';

/** Ancho de la columna de etiquetas de los bloques de datos. */
const ANCHO_ETIQUETA = 150;
const ALTO_FILA_PRODUCTO = 15;
/** Zona fija del pie: vigencia, firma del Director Técnico y línea de verificación. */
const Y_VIGENCIA = 566;
const ALTO_VIGENCIA = 44;
const Y_FIRMA = 636;

/**
 * Certificado de Saneamiento Ambiental: una sola hoja A4 con marco, lista para imprimir. Se dibuja con los datos
 * congelados al emitirlo (`datos.certificado`) y los datos de la empresa y del Director Técnico de la configuración. Lo
 * que no está configurado queda marcado, nunca inventado. Comparte el ciclo de los demás documentos (cola, SHA-256,
 * versiones): `RendererPorTipo` lo elige para los documentos con datos de certificado.
 */
@Injectable()
export class PdfkitCertificadoRenderer {
  /** `logoPorDefecto`: el logo empaquetado de GAFER; `null` = encabezado solo con texto (si la empresa no tiene logo propio). */
  constructor(private readonly logoPorDefecto: Buffer | null = cargarLogoGafer()) {}

  renderizar(datos: DatosInformePdf): Promise<Buffer> {
    const certificado = datos.certificado;
    if (!certificado) return Promise.reject(new Error(`El documento ${datos.documento.codigo} no tiene datos de certificado`));
    return new Promise((resolve, reject) => {
      // Sin márgenes de pdfkit: todo se ubica a mano y nada puede abrir una segunda hoja por su cuenta.
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        info: {
          Title: `Certificado de saneamiento ambiental ${datos.documento.codigo}`,
          Author: datos.empresa.razonSocial ?? 'GAFER',
          Producer: 'GAFER',
        },
      });
      const partes: Buffer[] = [];
      doc.on('data', (p: Buffer) => partes.push(p));
      doc.on('end', () => resolve(Buffer.concat(partes)));
      doc.on('error', reject);
      try {
        dibujar(doc, datos, certificado, abrirLogo(doc, datos, this.logoPorDefecto));
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }
}

function dibujar(doc: Doc, d: DatosInformePdf, c: CertificadoSaneamiento, logo: LogoAbierto | null): void {
  marco(doc);
  let y = encabezado(doc, d, logo);
  y = titulo(doc, d, y);
  y = introduccion(doc, d, y);
  y = bloque(doc, 'Cliente', y, [
    ['Razón social', d.cliente.razonSocial],
    ['RUC', d.cliente.ruc],
    ['Dirección fiscal', d.cliente.direccionFiscal],
  ]);
  y = bloque(doc, 'Establecimiento', y, establecimiento(d));
  y = bloque(doc, 'Servicio realizado', y, [
    ['Servicios', c.tiposServicio.map((t) => NOMBRES_TIPO_SERVICIO[t] ?? t).join(', ')],
    ['Fecha del servicio', fecha(c.fechaServicio)],
    ['Área tratada', c.areaTratadaM2 == null ? '—' : `${numero(c.areaTratadaM2)} m²`],
    ['Informe de referencia', `${c.informeCodigo} (inspección ${c.inspeccionCodigo})`],
  ]);
  productos(doc, c, y);
  vigencia(doc, c);
  firma(doc, d);
  verificacion(doc, d, c);
}

/** Doble marco alrededor de la hoja. */
function marco(doc: Doc): void {
  doc.save().lineWidth(1.6).strokeColor(COLOR_MARCO).rect(22, 22, ANCHO_HOJA - 44, ALTO_HOJA - 44).stroke().restore();
  doc.save().lineWidth(0.5).strokeColor(COLOR_MARCO).rect(27, 27, ANCHO_HOJA - 54, ALTO_HOJA - 54).stroke().restore();
}

/** Texto acotado a `lineas` renglones: un dato larguísimo se corta con "…" en vez de empujar la hoja. */
function texto(doc: Doc, valor: string, x: number, y: number, opciones: { ancho: number; lineas?: number; alinear?: 'left' | 'center' | 'justify' }): number {
  const alto = doc.currentLineHeight(true) * (opciones.lineas ?? 2);
  const ocupado = Math.min(doc.heightOfString(valor, { width: opciones.ancho, align: opciones.alinear }), alto);
  doc.text(valor, x, y, { width: opciones.ancho, height: alto, ellipsis: true, align: opciones.alinear ?? 'left' });
  return y + ocupado;
}

/** Alto del logo centrado sobre los datos de la empresa. */
const ALTO_LOGO = 54;

function encabezado(doc: Doc, d: DatosInformePdf, logo: LogoAbierto | null): number {
  const e = d.empresa;
  let y = 44;
  if (logo) {
    const ancho = Math.min(ANCHO_UTIL, (logo.width * ALTO_LOGO) / logo.height);
    if (dibujarLogo(doc, logo, MARGEN + (ANCHO_UTIL - ancho) / 2, y - 6, ALTO_LOGO, ancho) > 0) y += ALTO_LOGO;
  }
  doc.font('Helvetica-Bold').fontSize(13).fillColor(COLOR_MARCO);
  y = texto(doc, e.razonSocial ?? 'Razón social no configurada', MARGEN, y, { ancho: ANCHO_UTIL, alinear: 'center' });
  doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_TEXTO);
  y = texto(doc, `RUC ${e.ruc ?? NO_CONFIGURADO}  ·  Resolución sanitaria / licencia: ${e.resolucionSanitaria ?? NO_CONFIGURADO}`, MARGEN, y + 3, {
    ancho: ANCHO_UTIL,
    alinear: 'center',
  });
  const contacto = [e.direccion, e.telefono ? `Teléfono ${e.telefono}` : null].filter(Boolean).join('  ·  ');
  doc.fillColor(COLOR_SUAVE);
  y = texto(doc, contacto || `Dirección: ${NO_CONFIGURADO}`, MARGEN, y + 1, { ancho: ANCHO_UTIL, alinear: 'center' });
  y += 8;
  doc.save().moveTo(MARGEN, y).lineTo(MARGEN + ANCHO_UTIL, y).lineWidth(1).strokeColor(COLOR_MARCO).stroke().restore();
  doc.save().moveTo(MARGEN, y + 2.5).lineTo(MARGEN + ANCHO_UTIL, y + 2.5).lineWidth(0.4).strokeColor(COLOR_MARCO).stroke().restore();
  return y + 14;
}

function titulo(doc: Doc, d: DatosInformePdf, y: number): number {
  doc.font('Helvetica-Bold').fontSize(19).fillColor(COLOR_MARCO);
  doc.text(TITULO_CERTIFICADO_SANEAMIENTO, MARGEN, y, { width: ANCHO_UTIL, align: 'center', characterSpacing: 0.6, lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLOR_TEXTO);
  doc.text(`N° ${d.documento.codigo}`, MARGEN, y + 27, { width: ANCHO_UTIL, align: 'center', lineBreak: false });
  return y + 52;
}

function introduccion(doc: Doc, d: DatosInformePdf, y: number): number {
  const empresa = d.empresa.razonSocial ?? 'La empresa';
  doc.font('Helvetica').fontSize(10).fillColor(COLOR_TEXTO);
  const fin = texto(
    doc,
    `${empresa} certifica que realizó los servicios de saneamiento ambiental que se detallan a continuación, en el establecimiento del cliente indicado, con productos autorizados por la autoridad sanitaria.`,
    MARGEN,
    y,
    { ancho: ANCHO_UTIL, lineas: 4, alinear: 'justify' },
  );
  return fin + 10;
}

function establecimiento(d: DatosInformePdf): Array<[string, string]> {
  if (!d.sede) return [['Dirección del establecimiento', d.cliente.direccionFiscal]];
  const s = d.sede;
  return [
    ['Establecimiento', s.nombre],
    ['Dirección del establecimiento', [s.direccion, s.distrito, s.provincia, s.departamento].filter((p) => p?.trim()).join(', ')],
  ];
}

/** Título del bloque con un filete, y sus filas etiqueta / valor. */
function bloque(doc: Doc, nombre: string, y: number, filas: Array<[string, string]>): number {
  doc.font('Helvetica-Bold').fontSize(9).fillColor(COLOR_MARCO).text(nombre.toUpperCase(), MARGEN, y, { width: ANCHO_UTIL, characterSpacing: 0.5, lineBreak: false });
  doc.save().moveTo(MARGEN, y + 12).lineTo(MARGEN + ANCHO_UTIL, y + 12).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
  let fila = y + 17;
  for (const [etiqueta, valor] of filas) {
    doc.font('Helvetica').fontSize(9).fillColor(COLOR_SUAVE).text(etiqueta, MARGEN, fila, { width: ANCHO_ETIQUETA - 8, lineBreak: false });
    doc.font('Helvetica').fontSize(9.5).fillColor(COLOR_TEXTO);
    fila = texto(doc, valor || '—', MARGEN + ANCHO_ETIQUETA, fila, { ancho: ANCHO_UTIL - ANCHO_ETIQUETA }) + 3;
  }
  return fila + 8;
}

/** Tabla de productos en el espacio que queda hasta la vigencia; lo que no entra se resume en una línea. */
function productos(doc: Doc, c: CertificadoSaneamiento, y: number): void {
  doc.font('Helvetica-Bold').fontSize(9).fillColor(COLOR_MARCO).text('PRODUCTOS UTILIZADOS', MARGEN, y, { width: ANCHO_UTIL, characterSpacing: 0.5, lineBreak: false });
  doc.save().moveTo(MARGEN, y + 12).lineTo(MARGEN + ANCHO_UTIL, y + 12).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
  let fila = y + 17;
  if (c.productos.length === 0) {
    doc.font('Helvetica-Oblique').fontSize(9).fillColor(COLOR_SUAVE).text('Sin productos registrados en el servicio.', MARGEN, fila, { width: ANCHO_UTIL, lineBreak: false });
    return;
  }
  const anchoProducto = ANCHO_UTIL * 0.6;
  doc.save().rect(MARGEN, fila, ANCHO_UTIL, ALTO_FILA_PRODUCTO).fill(COLOR_FONDO).restore();
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO);
  doc.text('Producto', MARGEN + 5, fila + 4, { width: anchoProducto - 10, lineBreak: false });
  doc.text('Registro sanitario DIGESA', MARGEN + anchoProducto + 5, fila + 4, { width: ANCHO_UTIL - anchoProducto - 10, lineBreak: false });
  fila += ALTO_FILA_PRODUCTO;

  const caben = Math.max(0, Math.floor((Y_VIGENCIA - 12 - fila) / ALTO_FILA_PRODUCTO));
  const mostrados: ProductoCertificado[] = c.productos.length <= caben ? c.productos : c.productos.slice(0, Math.max(0, caben - 1));
  doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_TEXTO);
  for (const p of mostrados) {
    doc.text(p.nombre, MARGEN + 5, fila + 4, { width: anchoProducto - 10, height: 10, ellipsis: true, lineBreak: false });
    doc.text(p.registroDigesa || '—', MARGEN + anchoProducto + 5, fila + 4, { width: ANCHO_UTIL - anchoProducto - 10, height: 10, ellipsis: true, lineBreak: false });
    doc.save().moveTo(MARGEN, fila + ALTO_FILA_PRODUCTO).lineTo(MARGEN + ANCHO_UTIL, fila + ALTO_FILA_PRODUCTO).lineWidth(0.3).strokeColor(COLOR_LINEA).stroke().restore();
    fila += ALTO_FILA_PRODUCTO;
  }
  const restantes = c.productos.length - mostrados.length;
  if (restantes > 0) {
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLOR_SUAVE);
    doc.text(`y ${restantes} productos más: ver el informe ${c.informeCodigo}.`, MARGEN + 5, fila + 4, { width: ANCHO_UTIL - 10, lineBreak: false });
  }
}

/**
 * Versión 1: vencía a los días de vigencia desde el servicio. Versión 2 (Spec §4, §7.3): las fechas las ingresó quien lo
 * emitió; la vigencia son los días entre la emisión y el vencimiento.
 */
function textoVigencia(c: CertificadoSaneamiento): string {
  if (c.version !== 2) return `${c.vigenciaDias} días desde el servicio`;
  const dias = Math.round((Date.parse(`${c.vigenteHasta}T00:00:00Z`) - Date.parse(`${c.fechaEmision}T00:00:00Z`)) / 86_400_000);
  return `${dias} ${dias === 1 ? 'día' : 'días'} desde la emisión`;
}

/** Emisión y vigencia, destacadas en tres celdas. */
function vigencia(doc: Doc, c: CertificadoSaneamiento): void {
  const celdas: Array<[string, string]> = [
    ['Fecha de emisión', fecha(c.fechaEmision)],
    ['Vigente hasta', fecha(c.vigenteHasta)],
    ['Vigencia', textoVigencia(c)],
  ];
  const ancho = ANCHO_UTIL / celdas.length;
  doc.save().rect(MARGEN, Y_VIGENCIA, ANCHO_UTIL, ALTO_VIGENCIA).fill(COLOR_FONDO).restore();
  doc.save().rect(MARGEN, Y_VIGENCIA, ANCHO_UTIL, ALTO_VIGENCIA).lineWidth(0.8).strokeColor(COLOR_MARCO).stroke().restore();
  celdas.forEach(([etiqueta, valor], i) => {
    const x = MARGEN + i * ancho;
    if (i > 0) doc.save().moveTo(x, Y_VIGENCIA + 6).lineTo(x, Y_VIGENCIA + ALTO_VIGENCIA - 6).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
    doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_SUAVE).text(etiqueta, x, Y_VIGENCIA + 8, { width: ancho, align: 'center', lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(i === 2 ? 10 : 12).fillColor(COLOR_TEXTO).text(valor, x, Y_VIGENCIA + 22, { width: ancho, align: 'center', lineBreak: false });
  });
}

/** Firma del Director Técnico: imagen de la configuración o la marca de ausencia, nunca una firma inventada. */
function firma(doc: Doc, d: DatosInformePdf): void {
  const ancho = 220;
  const x = MARGEN + (ANCHO_UTIL - ancho) / 2;
  const altoImagen = 62;
  let dibujada = false;
  if (d.director.firma) {
    try {
      doc.image(d.director.firma, x + 20, Y_FIRMA, { fit: [ancho - 40, altoImagen], align: 'center', valign: 'bottom' });
      dibujada = true;
    } catch {
      dibujada = false;
    }
  }
  if (!dibujada) {
    doc.font('Helvetica-Oblique').fontSize(8).fillColor(COLOR_SUAVE).text('Firma no configurada', x, Y_FIRMA + altoImagen - 14, { width: ancho, align: 'center', lineBreak: false });
  }
  const linea = Y_FIRMA + altoImagen + 4;
  doc.save().moveTo(x, linea).lineTo(x + ancho, linea).lineWidth(0.6).strokeColor(COLOR_TEXTO).stroke().restore();
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COLOR_TEXTO).text(d.director.nombre || NO_CONFIGURADO, x - 40, linea + 5, { width: ancho + 80, align: 'center', lineBreak: false });
  doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_TEXTO).text(`CIP N° ${d.director.cip || NO_CONFIGURADO}`, x, linea + 18, { width: ancho, align: 'center', lineBreak: false });
  doc.font('Helvetica').fontSize(8.5).fillColor(COLOR_SUAVE).text('Director Técnico', x, linea + 30, { width: ancho, align: 'center', lineBreak: false });
}

/** Sin la huella SHA-256 (se calcula sobre estos mismos bytes): el código basta para ubicar el certificado y su PDF. */
function verificacion(doc: Doc, d: DatosInformePdf, c: CertificadoSaneamiento): void {
  const y = ALTO_HOJA - 66;
  doc.save().moveTo(MARGEN, y - 6).lineTo(MARGEN + ANCHO_UTIL, y - 6).lineWidth(0.3).strokeColor(COLOR_LINEA).stroke().restore();
  doc.font('Helvetica').fontSize(7.5).fillColor(COLOR_SUAVE);
  doc.text(
    `Verificación: ${d.documento.codigo}. Emitido sobre el informe ${c.informeCodigo} (inspección ${c.inspeccionCodigo}). ` +
      'La autenticidad de este certificado se confirma con su código ante la empresa emisora.',
    MARGEN,
    y,
    { width: ANCHO_UTIL, align: 'center', height: 22, ellipsis: true },
  );
}

/** AAAA-MM-DD → dd/mm/aaaa. */
function fecha(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

function numero(valor: number): string {
  return new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(valor);
}
