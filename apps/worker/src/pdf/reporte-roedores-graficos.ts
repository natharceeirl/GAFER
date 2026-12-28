import PDFDocument from 'pdfkit';

/**
 * Gráficos vectoriales del Reporte de Inspección de Roedores (spec §10.2), dibujados con pdfkit sin navegador: línea,
 * torta, barras horizontales y barra de progreso. Cada función dibuja dentro de la caja que recibe y no mueve el cursor
 * del documento; quien llama reserva el espacio.
 */

type Doc = InstanceType<typeof PDFDocument>;

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

const TEXTO = '#1f2933';
const SUAVE = '#6b7280';
const EJE = '#9aa5b1';
const GUIA = '#e3e7eb';
/** Dibuja sin mover el cursor del documento: `doc.text` lo deja bajo el último texto escrito. */
function sinMoverCursor<T>(doc: Doc, dibujar: () => T): T {
  const { x, y } = doc;
  try {
    return dibujar();
  } finally {
    doc.x = x;
    doc.y = y;
  }
}

/** Serie principal de los gráficos: el verde de GAFER del mapa web. */
export const COLOR_SERIE = '#056138';

/**
 * Línea (§10.2 evolución de actividad): un punto por visita con su valor encima, eje Y entero desde 0 y la fecha de
 * cada visita bajo el eje X (si no caben todas, se espacian).
 */
export function graficoDeLinea(doc: Doc, caja: Caja, puntos: ReadonlyArray<{ etiqueta: string; valor: number }>, color = COLOR_SERIE): void {
  return sinMoverCursor(doc, () => {
    const izquierda = 26;
    const abajo = 22;
    const area = { x: caja.x + izquierda, y: caja.y + 12, ancho: caja.ancho - izquierda - 10, alto: caja.alto - abajo - 12 };
    const maximo = Math.max(1, ...puntos.map((p) => p.valor));
    const paso = Math.max(1, Math.ceil(maximo / 4));
    const tope = paso * Math.ceil(maximo / paso);
    doc.save();
    doc.font('Helvetica').fontSize(7).fillColor(SUAVE);
    for (let v = 0; v <= tope; v += paso) {
      const y = area.y + area.alto - (v / tope) * area.alto;
      doc.save().moveTo(area.x, y).lineTo(area.x + area.ancho, y).lineWidth(0.4).strokeColor(GUIA).stroke().restore();
      doc.text(String(v), caja.x, y - 3.5, { width: izquierda - 5, align: 'right', lineBreak: false });
    }
    doc.save().moveTo(area.x, area.y).lineTo(area.x, area.y + area.alto).lineTo(area.x + area.ancho, area.y + area.alto).lineWidth(0.7).strokeColor(EJE).stroke().restore();
    const n = puntos.length;
    const xDe = (i: number) => (n === 1 ? area.x + area.ancho / 2 : area.x + 8 + (i * (area.ancho - 16)) / (n - 1));
    const yDe = (v: number) => area.y + area.alto - (v / tope) * area.alto;
    if (n > 1) {
      doc.save().moveTo(xDe(0), yDe(puntos[0].valor));
      puntos.slice(1).forEach((p, i) => doc.lineTo(xDe(i + 1), yDe(p.valor)));
      doc.lineWidth(1.6).strokeColor(color).stroke().restore();
    }
    const cadaCuanto = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(area.ancho / 42))));
    puntos.forEach((p, i) => {
      const x = xDe(i);
      const y = yDe(p.valor);
      doc.save().circle(x, y, 2.6).fill(color).restore();
      doc.font('Helvetica-Bold').fontSize(7).fillColor(TEXTO).text(String(p.valor), x - 15, y - 11, { width: 30, align: 'center', lineBreak: false });
      if (i % cadaCuanto === 0 || i === n - 1) {
        doc.font('Helvetica').fontSize(6.5).fillColor(SUAVE).text(p.etiqueta, x - 22, area.y + area.alto + 5, { width: 44, align: 'center', lineBreak: false });
      }
    });
    doc.restore();
  });
}

/** Paleta de las porciones de la torta: tonos distinguibles en impresión, del verde de GAFER hacia los cálidos. */
export const PALETA_TORTA = ['#056138', '#b3501e', '#93701c', '#2f6f9f', '#9c2c21', '#6b4c9a', '#4d7c0f', '#8a8f98'];

/** `detalle`: texto que sigue al porcentaje en la leyenda; sin él va el valor entre paréntesis. */
export interface PorcionTorta {
  etiqueta: string;
  valor: number;
  detalle?: string;
}

/**
 * Torta (§10.2 porcentaje por zona) con su leyenda a la derecha: cada porción con su porcentaje del total. Las
 * porciones en 0 solo figuran en la leyenda. Devuelve `false` (sin dibujar) si el total es 0.
 */
export function graficoDeTorta(doc: Doc, caja: Caja, porciones: ReadonlyArray<PorcionTorta>): boolean {
  return sinMoverCursor(doc, () => {
    const total = porciones.reduce((s, p) => s + p.valor, 0);
    if (total <= 0) return false;
    const radio = Math.min(caja.alto / 2 - 4, caja.ancho / 4);
    const c = { x: caja.x + radio + 4, y: caja.y + caja.alto / 2 };
    let angulo = -Math.PI / 2;
    doc.save();
    porciones.forEach((p, i) => {
      if (p.valor <= 0) return;
      const barrido = (p.valor / total) * Math.PI * 2;
      const color = PALETA_TORTA[i % PALETA_TORTA.length];
      if (barrido >= Math.PI * 2 - 1e-6) {
        doc.save().circle(c.x, c.y, radio).fill(color).restore();
      } else {
        const pasos = Math.max(2, Math.ceil(barrido / (Math.PI / 90)));
        const vertices: Array<[number, number]> = [[c.x, c.y]];
        for (let k = 0; k <= pasos; k++) {
          const a = angulo + (barrido * k) / pasos;
          vertices.push([c.x + radio * Math.cos(a), c.y + radio * Math.sin(a)]);
        }
        doc.save().polygon(...vertices).fill(color).restore();
      }
      const medio = angulo + barrido / 2;
      if (barrido > 0.35) {
        const porcentaje = `${Math.round((p.valor / total) * 100)}%`;
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');
        doc.text(porcentaje, c.x + radio * 0.62 * Math.cos(medio) - 15, c.y + radio * 0.62 * Math.sin(medio) - 4, { width: 30, align: 'center', lineBreak: false });
      }
      angulo += barrido;
    });
    doc.save().circle(c.x, c.y, radio).lineWidth(0.8).strokeColor('#ffffff').stroke().restore();
    const xLeyenda = c.x + radio + 18;
    const anchoLeyenda = caja.x + caja.ancho - xLeyenda;
    porciones.forEach((p, i) => {
      const y = caja.y + 6 + i * 15;
      doc.save().rect(xLeyenda, y, 9, 9).fill(PALETA_TORTA[i % PALETA_TORTA.length]).restore();
      const porcentaje = Math.round((p.valor / total) * 100);
      doc.font('Helvetica').fontSize(8).fillColor(TEXTO);
      doc.text(`${p.etiqueta}: ${porcentaje}%${p.detalle ?? ` (${p.valor})`}`, xLeyenda + 14, y + 0.5, { width: anchoLeyenda - 14, lineBreak: false, ellipsis: true });
    });
    doc.restore();
    return true;
  });
}

/** Alto de una barra horizontal (con su separación). */
export const ALTO_BARRA = 16;

/**
 * Barras horizontales (§10.2 estado actual): una por categoría con su etiqueta a la izquierda y su valor al final. El
 * largo es proporcional al máximo del grupo. Devuelve el alto dibujado.
 */
export function barrasHorizontales(
  doc: Doc,
  x: number,
  y: number,
  ancho: number,
  barras: ReadonlyArray<{ etiqueta: string; valor: number; color: string }>,
): number {
  return sinMoverCursor(doc, () => {
    const anchoEtiqueta = Math.min(150, ancho * 0.38);
    const anchoBarra = ancho - anchoEtiqueta - 30;
    const maximo = Math.max(1, ...barras.map((b) => b.valor));
    doc.save();
    barras.forEach((b, i) => {
      const yb = y + i * ALTO_BARRA;
      doc.font('Helvetica').fontSize(8).fillColor(TEXTO).text(b.etiqueta, x, yb + 2, { width: anchoEtiqueta - 6, lineBreak: false, ellipsis: true });
      doc.save().rect(x + anchoEtiqueta, yb + 1, anchoBarra, ALTO_BARRA - 5).fill('#f1f3f5').restore();
      if (b.valor > 0) doc.save().rect(x + anchoEtiqueta, yb + 1, Math.max(2, (b.valor / maximo) * anchoBarra), ALTO_BARRA - 5).fill(b.color).restore();
      doc.font('Helvetica-Bold').fontSize(8).fillColor(TEXTO).text(String(b.valor), x + anchoEtiqueta + anchoBarra + 5, yb + 2, { width: 25, lineBreak: false });
    });
    doc.restore();
    return barras.length * ALTO_BARRA;
  });
}

/** Barra de progreso (§10.2 cumplimiento): el avance en verde sobre el total, con el porcentaje dentro. */
export function barraDeProgreso(doc: Doc, caja: Caja, avance: number, total: number, color = COLOR_SERIE): void {
  return sinMoverCursor(doc, () => {
    const fraccion = total > 0 ? Math.min(1, avance / total) : 0;
    doc.save();
    doc.save().roundedRect(caja.x, caja.y, caja.ancho, caja.alto, caja.alto / 2).fill('#e3e7eb').restore();
    if (fraccion > 0) doc.save().roundedRect(caja.x, caja.y, Math.max(caja.alto, caja.ancho * fraccion), caja.alto, caja.alto / 2).fill(color).restore();
    const porcentaje = `${Math.round(fraccion * 100)}%`;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(fraccion > 0.12 ? '#ffffff' : TEXTO);
    doc.text(porcentaje, caja.x + 6, caja.y + caja.alto / 2 - 4, { width: Math.max(40, caja.ancho * fraccion - 12), align: fraccion > 0.12 ? 'right' : 'left', lineBreak: false });
    doc.restore();
  });
}
