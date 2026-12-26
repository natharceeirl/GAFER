import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { DatosInformePdf, PdfRendererPort } from '@gafer/api';

export const TEXTO_BORRADOR = 'BORRADOR';
export const NOTA_VISTA_PREVIA = 'Vista previa: no válido como documento final';

/** Gris suave y transparente: se lee el contenido debajo, pero nadie confunde la hoja con el PDF emitido. */
const COLOR_MARCA = rgb(0.45, 0.45, 0.45);
const OPACIDAD_MARCA = 0.18;
const COLOR_NOTA = rgb(0.35, 0.35, 0.35);
const TAMANO_NOTA = 7;
/** La nota va debajo del pie del informe (que empieza a ~40 pt del borde inferior). */
const ALTO_NOTA = 14;

/**
 * Marca cada hoja del PDF con "BORRADOR" en diagonal y, al pie, la nota de vista previa. Se aplica sobre el PDF ya
 * dibujado (informe, certificado o reporte, con sus anexos), así que vale para hojas de cualquier tamaño.
 */
export async function marcarBorrador(pdf: Buffer): Promise<Buffer> {
  const documento = await PDFDocument.load(pdf, { updateMetadata: false });
  const negrita = await documento.embedFont(StandardFonts.HelveticaBold);
  const normal = await documento.embedFont(StandardFonts.Helvetica);

  for (const pagina of documento.getPages()) {
    const { width, height } = pagina.getSize();
    const angulo = Math.atan2(height, width);
    // El texto ocupa ~60 % de la diagonal de la hoja.
    const tamano = (Math.hypot(width, height) * 0.6) / negrita.widthOfTextAtSize(TEXTO_BORRADOR, 1);
    const ancho = negrita.widthOfTextAtSize(TEXTO_BORRADOR, tamano);
    const alto = negrita.heightAtSize(tamano, { descender: false });
    // pdf-lib gira alrededor del punto de inicio: se corre para que el centro del texto caiga en el centro de la hoja.
    const x = width / 2 - (ancho / 2) * Math.cos(angulo) + (alto / 2) * Math.sin(angulo);
    const y = height / 2 - (ancho / 2) * Math.sin(angulo) - (alto / 2) * Math.cos(angulo);
    pagina.drawText(TEXTO_BORRADOR, { x, y, size: tamano, font: negrita, color: COLOR_MARCA, opacity: OPACIDAD_MARCA, rotate: degrees((angulo * 180) / Math.PI) });

    const anchoNota = normal.widthOfTextAtSize(NOTA_VISTA_PREVIA, TAMANO_NOTA);
    pagina.drawText(NOTA_VISTA_PREVIA, { x: (width - anchoNota) / 2, y: Math.min(ALTO_NOTA, height / 4), size: TAMANO_NOTA, font: normal, color: COLOR_NOTA });
  }
  return Buffer.from(await documento.save());
}

/**
 * Vista previa: el mismo renderizador del PDF final (`base`) y, encima, la marca de borrador. El borrador aún no está
 * aprobado: nunca dibuja una aprobación (la de un documento reabierto sería la anterior). No calcula huellas ni guarda
 * nada: eso lo decide el caso de uso, y el de la vista previa no lo hace.
 */
export class RendererBorrador implements PdfRendererPort {
  constructor(readonly base: PdfRendererPort) {}

  async renderizar(datos: DatosInformePdf): Promise<Buffer> {
    return marcarBorrador(await this.base.renderizar({ ...datos, aprobacion: null }));
  }
}
