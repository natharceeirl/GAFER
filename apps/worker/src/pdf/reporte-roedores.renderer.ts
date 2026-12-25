import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { DatosInformePdf, PdfRendererPort } from '@gafer/api';
import {
  EstadoVisitaEstacionSchema,
  LEYENDA_ESTADO_VISITA,
  LEYENDA_TIPO_DISPOSITIVO,
  TIPOS_DISPOSITIVO,
  estadoVisitaDeEstacion,
  tipoDispositivoDeEstacion,
} from '@gafer/contracts';
import type {
  ColorAura,
  ColorIcono,
  EstacionReporteRoedores,
  EstadoVisitaEstacion,
  ImagenPlanoReporteRoedores,
  InspeccionRegistrada,
  PlanoReporteRoedores,
  PosicionEnImagen,
  Punto,
  ReporteRoedores,
  TipoDispositivo,
  TipoEstacion,
} from '@gafer/contracts';
import { abrirLogo, cargarLogoGafer, dibujarLogo, type LogoAbierto } from './logo-gafer';

type Doc = InstanceType<typeof PDFDocument>;

/**
 * GAF-102: cómo se dibujan las estaciones. `null` es un reporte congelado antes de GAF-102 y se dibuja como entonces
 * (forma por tipo de estación, borde por consumo y aura). Con leyenda de GAFER, el aura solo si se congeló con ella.
 */
type Leyenda = { aura: boolean } | null;

/** Colores del mapa web en tema claro (`--gf-verde`, `--gf-amarillo`, `--gf-naranja`, `--gf-rojo`). */
export const COLORES_AURA: Record<Exclude<ColorAura, 'SIN_COLOR'>, string> = {
  VERDE: '#056138',
  AMARILLO: '#93701c',
  NARANJA: '#b3501e',
  ROJO: '#9c2c21',
};
export const COLORES_ICONO: Record<ColorIcono, string> = { VERDE: '#056138', ROJO: '#9c2c21' };

const TINTA = '#0f1110';
const COLOR_TEXTO = '#1f2933';
const COLOR_SUAVE = '#6b7280';
const COLOR_LINEA = '#9aa5b1';
const COLOR_FONDO = '#eef1f4';
const COLOR_CUADRICULA = '#b9b2a8';
const PAPEL = '#ffffff';

const ANCHO_PAGINA = 595.28;
const ALTO_PAGINA = 841.89;
const MARGEN = 40;
const ANCHO_UTIL = ANCHO_PAGINA - MARGEN * 2;
const BAJO_MARGEN = ALTO_PAGINA - MARGEN - 20;
const ALTO_MAPA = 330;

/** Mismas medidas que el lienzo web, en unidades del plano. */
const TAMANO_CUADRICULA = 32;
const RADIO_ESTACION = 10;
const RADIO_AURA = 17;
/** Opacidad del halo propio de cada estación (igual que el lienzo web). */
const OPACIDAD_HALO = 0.28;
/** GAF-102: marcador de la leyenda de GAFER, en unidades del plano (igual que el lienzo web). */
const RADIO_MARCADOR = 16;
const RADIO_AURA_MARCADOR = 24;
/** Radio del círculo de estado respecto del triángulo: queda inscrito (toca sus lados). */
const PROPORCION_CIRCULO = 0.5;
/**
 * Sobre la imagen del plano (GAF-101) no hay escala del terreno: como en la web, la estación mide lo mismo con
 * cualquier imagen. Una unidad del plano se dibuja como un píxel CSS (0,75 pt): la estación queda del tamaño de la web
 * (22 px) y el mapa de calor conserva su radio de irradiación.
 */
const ESCALA_SOBRE_IMAGEN = 0.75;

const TEXTO_AURA: Record<ColorAura, string> = { SIN_COLOR: 'Sin aura', VERDE: 'Verde', AMARILLO: 'Amarillo', NARANJA: 'Naranja', ROJO: 'Rojo' };
const NIVELES: ColorAura[] = ['SIN_COLOR', 'VERDE', 'AMARILLO', 'NARANJA', 'ROJO'];
const COLUMNA_AURA: Record<ColorAura, string> = {
  SIN_COLOR: 'Sin aura',
  VERDE: 'Aura verde',
  AMARILLO: 'Aura amarilla',
  NARANJA: 'Aura naranja',
  ROJO: 'Aura roja',
};
const TEXTO_TIPO: Record<TipoEstacion, string> = { CEBO_RATICIDA: 'Cebo raticida', TRAMPA_MECANICA: 'Trampa mecánica' };
const TEXTO_ESTADO_FISICO: Record<string, string> = { BUENAS_CONDICIONES: 'Buenas condiciones', MALAS_CONDICIONES: 'Malas condiciones' };
const SIN_DATO = '—';

/**
 * Reporte de Inspección de Roedores (GAF-63) con pdfkit, dibujado en vectores (sin navegador). Por cada plano: el mapa
 * murino sobre su cuadrícula o sobre la imagen del plano (GAF-101), el mapa de calor (aura de las últimas 4 inspecciones con irradiación, igual que el lienzo
 * web), las leyendas del ícono y del aura por separado, las estaciones y el historial de consumo; al inicio, el resumen.
 *
 * Usa solo los datos congelados al crear el reporte (`datos.reporteRoedores`), nunca el mapa vivo. El modelo oficial del
 * reporte de GAFER aún no se entrega (GAF-59): este diseño es provisional y deliberadamente simple.
 */
@Injectable()
export class PdfkitReporteRoedoresRenderer implements PdfRendererPort {
  /** `logoPorDefecto`: el logo empaquetado de GAFER; `null` = encabezado solo con texto (si la empresa no tiene logo propio). */
  constructor(private readonly logoPorDefecto: Buffer | null = cargarLogoGafer()) {}

  renderizar(datos: DatosInformePdf): Promise<Buffer> {
    const reporte = datos.reporteRoedores;
    if (!reporte) {
      return Promise.reject(new Error(`El documento ${datos.documento.codigo} no tiene datos de reporte de roedores`));
    }
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: MARGEN, bottom: MARGEN + 20, left: MARGEN, right: MARGEN },
        bufferPages: true,
        info: { Title: `Reporte de inspección de roedores ${datos.documento.codigo}`, Author: datos.empresa.razonSocial ?? 'GAFER', Producer: 'GAFER' },
      });
      const partes: Buffer[] = [];
      doc.on('data', (p: Buffer) => partes.push(p));
      doc.on('end', () => resolve(Buffer.concat(partes)));
      doc.on('error', reject);
      const leyenda: Leyenda = reporte.presentacion?.marcador === 'TIPO_Y_ESTADO' ? { aura: reporte.presentacion.aura } : null;
      try {
        encabezado(doc, datos, reporte, abrirLogo(doc, datos, this.logoPorDefecto));
        if (leyenda) resumenGafer(doc, reporte, leyenda.aura);
        else resumen(doc, reporte);
        for (const plano of reporte.planos) dibujarPlano(doc, plano, datos.imagenesPlanos?.[plano.planoId], leyenda);
        numerarPaginas(doc, datos.documento.codigo);
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Encabezado y resumen
// ---------------------------------------------------------------------------

/** Alto del logo a la izquierda del encabezado; la razón social va a su derecha. */
const ALTO_LOGO = 38;

function encabezado(doc: Doc, d: DatosInformePdf, r: ReporteRoedores, logo: LogoAbierto | null): void {
  const anchoLogo = dibujarLogo(doc, logo, MARGEN, MARGEN, ALTO_LOGO, 90);
  const xEmpresa = anchoLogo > 0 ? MARGEN + anchoLogo + 10 : MARGEN;
  const yEmpresa = anchoLogo > 0 ? MARGEN + (ALTO_LOGO - 10) / 2 : MARGEN;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLOR_TEXTO);
  doc.text(d.empresa.razonSocial ?? 'GAFER', xEmpresa, yEmpresa, { width: MARGEN + ANCHO_UTIL / 2 - xEmpresa, lineBreak: false });
  doc.text(d.documento.codigo, MARGEN + ANCHO_UTIL / 2, yEmpresa, { width: ANCHO_UTIL / 2, align: 'right', lineBreak: false });
  const yTitulo = anchoLogo > 0 ? MARGEN + ALTO_LOGO + 10 : MARGEN + 22;
  doc.font('Helvetica-Bold').fontSize(15).text('REPORTE DE INSPECCIÓN DE ROEDORES', MARGEN, yTitulo, { width: ANCHO_UTIL, align: 'center' });
  doc.moveDown(0.6);

  const sede = d.sede ? [d.sede.nombre, d.sede.direccion, d.sede.distrito].filter((s) => s?.trim()).join(' · ') : SIN_DATO;
  const aprobacion = d.aprobacion
    ? `Aprobado por: ${d.aprobacion.nombre ?? d.aprobacion.usuario} (${d.aprobacion.cargo}) el ${fechaLima(d.aprobacion.fecha)}`
    : 'Aprobación: pendiente';
  const lineas = [
    `Cliente: ${d.cliente.razonSocial} · RUC ${d.cliente.ruc}`,
    `Sede: ${sede}`,
    `Visita: ${fecha(r.fechaVisita)}`,
    `Período de la data: ${fecha(r.periodo.desde)} al ${fecha(r.periodo.hasta)}`,
    aprobacion,
    `Director técnico: ${d.director.nombre || SIN_DATO}${d.director.cip ? ` · CIP ${d.director.cip}` : ''}`,
  ];
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO);
  for (const linea of lineas) doc.text(linea, MARGEN, doc.y, { width: ANCHO_UTIL });
  doc.moveDown(0.8);
}

function resumen(doc: Doc, r: ReporteRoedores): void {
  titulo(doc, 'Resumen');
  nota(
    doc,
    'Estaciones presentes al cierre de la visita. El ícono refleja solo la última inspección; el aura, la tendencia de las ' +
      'últimas 4 inspecciones (sube o baja un nivel por visita y se cuenta desde la visita siguiente a la instalación).',
  );
  doc.moveDown(0.4);
  const fila = (nombre: string, estaciones: number, icono: Record<string, number>, aura: Record<string, number>): Celda[] => [
    nombre,
    String(estaciones),
    String(icono.VERDE ?? 0),
    String(icono.ROJO ?? 0),
    ...NIVELES.map((n) => String(aura[n] ?? 0)),
  ];
  const filas = r.planos.map((p) => fila(p.nombre, p.resumen.estaciones, p.resumen.icono, p.resumen.aura));
  if (r.planos.length > 1) {
    const suma = (de: (p: PlanoReporteRoedores) => Record<string, number>) =>
      r.planos.reduce<Record<string, number>>((acc, p) => {
        for (const [k, v] of Object.entries(de(p))) acc[k] = (acc[k] ?? 0) + v;
        return acc;
      }, {});
    filas.push(
      fila(
        'Total',
        r.planos.reduce((n, p) => n + p.resumen.estaciones, 0),
        suma((p) => p.resumen.icono),
        suma((p) => p.resumen.aura),
      ),
    );
  }
  tabla(
    doc,
    [
      { titulo: 'Plano', ancho: 0.2 },
      { titulo: 'Estaciones', ancho: 0.1 },
      { titulo: 'Sin consumo', ancho: 0.1 },
      { titulo: 'Con consumo', ancho: 0.1 },
      ...NIVELES.map((n) => ({ titulo: COLUMNA_AURA[n], ancho: 0.1, color: n === 'SIN_COLOR' ? undefined : COLORES_AURA[n] })),
    ],
    filas,
  );
  if (r.planosSinRegistro.length > 0) {
    doc.moveDown(0.4);
    nota(doc, `Planos sin estaciones registradas en esta visita: ${r.planosSinRegistro.join(', ')}`);
  }
}

const ESTADOS_VISITA = EstadoVisitaEstacionSchema.options;

/** Estaciones del plano por estado; los reportes congelados sin `porEstado` se cuentan desde sus estaciones. */
function porEstado(p: PlanoReporteRoedores): Record<string, number> {
  if (p.resumen.porEstado) return p.resumen.porEstado;
  const cuenta: Record<string, number> = {};
  for (const e of p.estaciones) {
    const estado = estadoVisitaDeEstacion(e.estacion);
    cuenta[estado] = (cuenta[estado] ?? 0) + 1;
  }
  return cuenta;
}

/** GAF-102: el resumen por estado en la visita (círculo de la leyenda) y, si el reporte lleva aura, por nivel de aura. */
function resumenGafer(doc: Doc, r: ReporteRoedores, aura: boolean): void {
  titulo(doc, 'Resumen');
  nota(
    doc,
    'Estaciones presentes al cierre de la visita según su estado en la visita.' +
      (aura ? ' El aura es la tendencia de las últimas 4 inspecciones (sube o baja un nivel por visita).' : ''),
  );
  doc.moveDown(0.4);
  const suma = (de: (p: PlanoReporteRoedores) => Record<string, number>) =>
    r.planos.reduce<Record<string, number>>((acc, p) => {
      for (const [k, v] of Object.entries(de(p))) acc[k] = (acc[k] ?? 0) + v;
      return acc;
    }, {});
  const conTotal = <T,>(filas: T[], total: () => T) => (r.planos.length > 1 ? [...filas, total()] : filas);
  const total = r.planos.reduce((n, p) => n + p.resumen.estaciones, 0);

  const filaEstados = (nombre: string, estaciones: number, estados: Record<string, number>): Celda[] => [
    nombre,
    String(estaciones),
    ...ESTADOS_VISITA.map((e) => String(estados[e] ?? 0)),
  ];
  tabla(
    doc,
    [
      { titulo: 'Plano', ancho: 0.24 },
      { titulo: 'Estaciones', ancho: 0.12 },
      ...ESTADOS_VISITA.map((e) => ({ titulo: LEYENDA_ESTADO_VISITA[e].texto, ancho: 0.16, color: LEYENDA_ESTADO_VISITA[e].color })),
    ],
    conTotal(
      r.planos.map((p) => filaEstados(p.nombre, p.resumen.estaciones, porEstado(p))),
      () => filaEstados('Total', total, suma(porEstado)),
    ),
  );

  if (aura) {
    doc.moveDown(0.6);
    const filaAura = (nombre: string, niveles: Record<string, number>): Celda[] => [nombre, ...NIVELES.map((n) => String(niveles[n] ?? 0))];
    tabla(
      doc,
      [
        { titulo: 'Plano', ancho: 0.24 },
        ...NIVELES.map((n) => ({ titulo: COLUMNA_AURA[n], ancho: 0.152, color: n === 'SIN_COLOR' ? undefined : COLORES_AURA[n] })),
      ],
      conTotal(
        r.planos.map((p) => filaAura(p.nombre, p.resumen.aura)),
        () => filaAura('Total', suma((p) => p.resumen.aura)),
      ),
    );
  }
  if (r.planosSinRegistro.length > 0) {
    doc.moveDown(0.4);
    nota(doc, `Planos sin estaciones registradas en esta visita: ${r.planosSinRegistro.join(', ')}`);
  }
}

// ---------------------------------------------------------------------------
// Plano: mapa, mapa de calor, leyendas, estaciones e historial
// ---------------------------------------------------------------------------

function dibujarPlano(doc: Doc, plano: PlanoReporteRoedores, bytesImagen: Buffer | undefined, leyenda: Leyenda): void {
  // El mapa, su nota y sus leyendas van juntos en la misma hoja.
  if (doc.y + 40 + ALTO_MAPA + (leyenda ? ALTO_LEYENDA_GAFER : 110) > BAJO_MARGEN) doc.addPage();
  titulo(doc, `Plano: ${plano.nombre}`);
  const y = doc.y + 2;
  const marco = { x: MARGEN, y, ancho: ANCHO_UTIL, alto: ALTO_MAPA };
  const imagen = plano.imagen && bytesImagen ? abrirImagen(doc, bytesImagen) : null;
  if (plano.imagen && imagen) {
    const alto = mapaConImagen(doc, plano, plano.imagen, imagen, marco, leyenda);
    doc.y = y + alto + 6;
    const ubicadas = new Set(plano.imagen.ubicaciones.map((u) => u.estacionId));
    const sinUbicar = plano.estaciones.filter((e) => !ubicadas.has(e.estacion.id)).map((e) => `E-${e.estacion.numero}`);
    if (sinUbicar.length > 0) nota(doc, `Estaciones sin ubicar en la imagen: ${sinUbicar.join(', ')}`);
  } else {
    mapa(doc, plano, marco, leyenda);
    doc.y = y + ALTO_MAPA + 6;
    if (plano.imagen) nota(doc, 'Imagen del plano no disponible: las estaciones se muestran sobre la cuadrícula.');
  }
  doc.y += 4;
  if (leyenda) leyendasGafer(doc, leyenda.aura, plano.estaciones.some((e) => tipoDispositivoDeEstacion(e.estacion) === 'TRAMPA_SIN_ESPECIFICAR'));
  else leyendas(doc);

  titulo(doc, 'Estaciones');
  if (leyenda) tablaEstacionesGafer(doc, plano, leyenda.aura);
  else
    tabla(
      doc,
      [
        { titulo: 'Estación', ancho: 0.16 },
        { titulo: 'Tipo', ancho: 0.28 },
        { titulo: 'Ícono (última inspección)', ancho: 0.28 },
        { titulo: 'Aura', ancho: 0.28 },
      ],
      plano.estaciones.map((e) => [
        `E-${e.estacion.numero}`,
        TEXTO_TIPO[e.estacion.tipoEstacion],
        { texto: e.estacion.colorIcono === 'ROJO' ? 'Con consumo' : 'Sin consumo', color: COLORES_ICONO[e.estacion.colorIcono] },
        celdaAura(e.estacion.colorAura),
      ]),
    );
  if (plano.estaciones.length === 0) nota(doc, 'El plano no tiene estaciones al cierre de la visita.');

  titulo(doc, 'Historial de consumo (últimas 4 inspecciones por estación)');
  tabla(
    doc,
    [
      { titulo: 'Estación', ancho: 0.09 },
      { titulo: 'Fecha', ancho: 0.12 },
      { titulo: 'Cebo', ancho: 0.16 },
      { titulo: 'Cantidad', ancho: 0.09 },
      { titulo: 'Consumo', ancho: 0.1 },
      { titulo: 'Repuesto', ancho: 0.09 },
      { titulo: 'Estado físico', ancho: 0.13 },
      { titulo: 'Observaciones', ancho: 0.22 },
    ],
    plano.estaciones.flatMap(filasDeHistorial),
  );
}

function celdaAura(aura: ColorAura): Celda {
  return { texto: TEXTO_AURA[aura], color: aura === 'SIN_COLOR' ? undefined : COLORES_AURA[aura] };
}

/** GAF-102: tipo de dispositivo (triángulo), estado en la visita (círculo) y, si el reporte lo lleva, el aura. */
function tablaEstacionesGafer(doc: Doc, plano: PlanoReporteRoedores, aura: boolean): void {
  tabla(
    doc,
    [
      { titulo: 'Estación', ancho: 0.16 },
      { titulo: 'Tipo de dispositivo', ancho: aura ? 0.28 : 0.42 },
      { titulo: 'Estado en la visita', ancho: aura ? 0.32 : 0.42 },
      ...(aura ? [{ titulo: 'Aura', ancho: 0.24 }] : []),
    ],
    plano.estaciones.map((e) => {
      const tipo = LEYENDA_TIPO_DISPOSITIVO[tipoDispositivoDeEstacion(e.estacion)];
      const estado = LEYENDA_ESTADO_VISITA[estadoVisitaDeEstacion(e.estacion)];
      return [
        `E-${e.estacion.numero}`,
        { texto: tipo.texto, color: tipo.color },
        { texto: estado.texto, color: estado.color },
        ...(aura ? [celdaAura(e.estacion.colorAura)] : []),
      ];
    }),
  );
}

/** §5.1: en malas condiciones, con la causa registrada (agua, polvo, calor...) si la hay. */
function estadoFisicoTexto(h: InspeccionRegistrada): string {
  const texto = TEXTO_ESTADO_FISICO[h.estadoFisico ?? ''] ?? h.estadoFisico ?? SIN_DATO;
  return h.estadoFisico === 'MALAS_CONDICIONES' && h.causaEstadoFisico ? `${texto} (${h.causaEstadoFisico})` : texto;
}

function filasDeHistorial(e: EstacionReporteRoedores): Celda[][] {
  const id = `E-${e.estacion.numero}`;
  if (e.historial.length === 0) return [[id, { texto: 'Sin inspecciones: instalada en la visita del reporte', span: 7 }]];
  return e.historial.map((h: InspeccionRegistrada) => [
    id,
    fecha(h.fecha),
    // GAF-102: una trampa no lleva cebo; su atrayente, si lo tiene, va en `tipoCebo`.
    h.tipoCebo ?? SIN_DATO,
    gramos(h.cantidadGramos),
    h.huboConsumo ? `Sí${h.porcentajeConsumo !== undefined ? ` (${h.porcentajeConsumo}%)` : ''}` : 'No',
    gramos(h.cantidadReposicion ?? h.cantidadRepuesta),
    h.estadoFisico ? estadoFisicoTexto(h) : SIN_DATO,
    h.observaciones ?? '',
  ]);
}

interface Marco {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Ajusta el plano (contorno y estaciones) al marco conservando la proporción y alineado a la cuadrícula. */
function escalaDelPlano(plano: PlanoReporteRoedores, marco: Marco) {
  const puntos: Punto[] = [...plano.puntos, ...plano.estaciones.map((e) => e.posicion)];
  if (puntos.length === 0) puntos.push({ x: 0, y: 0 }, { x: 320, y: 256 });
  const G = TAMANO_CUADRICULA;
  const minX = Math.floor((Math.min(...puntos.map((p) => p.x)) - G) / G) * G;
  const minY = Math.floor((Math.min(...puntos.map((p) => p.y)) - G) / G) * G;
  const maxX = Math.ceil((Math.max(...puntos.map((p) => p.x)) + G) / G) * G;
  const maxY = Math.ceil((Math.max(...puntos.map((p) => p.y)) + G) / G) * G;
  const s = Math.min(marco.ancho / (maxX - minX), marco.alto / (maxY - minY), 1.6);
  const x0 = marco.x + (marco.ancho - (maxX - minX) * s) / 2;
  const y0 = marco.y + (marco.alto - (maxY - minY) * s) / 2;
  return { s, minX, minY, maxX, maxY, a: (p: Punto) => ({ x: x0 + (p.x - minX) * s, y: y0 + (p.y - minY) * s }) };
}

type Escala = ReturnType<typeof escalaDelPlano>;

function mapa(doc: Doc, plano: PlanoReporteRoedores, marco: Marco, leyenda: Leyenda): void {
  const e = escalaDelPlano(plano, marco);
  doc.save().rect(marco.x, marco.y, marco.ancho, marco.alto).fill(PAPEL).restore();
  doc.save();
  doc.rect(marco.x, marco.y, marco.ancho, marco.alto).clip();
  fondoDelPlano(doc, e);

  const poligono = plano.puntos.map((p) => e.a(p)).map((p) => [p.x, p.y] as [number, number]);
  const cerrado = plano.cerrado && poligono.length >= 3;
  if (cerrado) {
    doc.save().polygon(...poligono).fillOpacity(0.12).fill(COLORES_AURA.VERDE).restore();
    // Mapa de calor (§5.4): cada estación con aura irradia un halo que se desvanece con la distancia; donde dos se
    // superponen el color se intensifica. Recortado al terreno, igual que el lienzo web.
    if (conAura(leyenda)) {
      doc.save();
      doc.polygon(...poligono).clip();
      mapaDeCalor(doc, plano.irradiacion.map((h) => ({ ...h, centro: e.a(h.posicion) })), e.s);
      doc.restore();
    }
  }
  if (poligono.length >= 2) {
    doc.save();
    doc.moveTo(poligono[0][0], poligono[0][1]);
    for (const [x, y] of poligono.slice(1)) doc.lineTo(x, y);
    if (cerrado) doc.closePath();
    else doc.dash(6, { space: 5 });
    doc.lineWidth(1.5).strokeColor(TINTA).stroke();
    doc.restore();
  }

  estacionesEn(doc, plano.estaciones.map((est) => ({ estacion: est.estacion, centro: e.a(est.posicion) })), Math.max(e.s, 0.55), leyenda);
  doc.restore();
  doc.save().rect(marco.x, marco.y, marco.ancho, marco.alto).lineWidth(0.6).strokeColor(COLOR_LINEA).stroke().restore();
}

/** Imagen abierta por pdfkit (`openImage`): ancho y alto del archivo, antes de aplicar la orientación EXIF. */
interface ImagenAbierta {
  width: number;
  height: number;
  orientation?: number;
}

/** pdfkit abre y dibuja una imagen ya abierta, pero sus tipos no lo declaran. */
type DocConImagenes = {
  openImage(src: Buffer): ImagenAbierta;
  image(src: ImagenAbierta, x: number, y: number, opciones: { width: number; height: number }): unknown;
};

/** Abre los bytes como imagen; `null` si pdfkit no los puede interpretar (el plano vuelve a la cuadrícula). */
function abrirImagen(doc: Doc, bytes: Buffer): ImagenAbierta | null {
  try {
    const imagen = (doc as unknown as DocConImagenes).openImage(bytes);
    return imagen.width > 0 && imagen.height > 0 ? imagen : null;
  } catch {
    return null;
  }
}

/**
 * Plano con imagen de fondo (GAF-101), como `PlanoConImagen` de la web: la imagen ocupa el ancho disponible sin
 * deformarse (a lo sumo el alto del mapa) y cada estación se ubica con su posición relativa a la imagen (0 a 1). El
 * mapa de calor irradia desde esas mismas posiciones, recortado a la imagen. Devuelve el alto dibujado.
 */
function mapaConImagen(
  doc: Doc,
  plano: PlanoReporteRoedores,
  congelada: ImagenPlanoReporteRoedores,
  imagen: ImagenAbierta,
  marco: Marco,
  leyenda: Leyenda,
): number {
  // pdfkit gira la imagen según su orientación EXIF (como el navegador): se ajusta con las medidas ya giradas.
  const girada = (imagen.orientation ?? 1) > 4;
  const anchoImagen = girada ? imagen.height : imagen.width;
  const altoImagen = girada ? imagen.width : imagen.height;
  const escala = Math.min(marco.ancho / anchoImagen, marco.alto / altoImagen);
  const ancho = anchoImagen * escala;
  const alto = altoImagen * escala;
  const x = marco.x + (marco.ancho - ancho) / 2;
  const y = marco.y;
  const a = (p: PosicionEnImagen): Punto => ({ x: x + p.x * ancho, y: y + p.y * alto });
  const posiciones = new Map(congelada.ubicaciones.map((u) => [u.estacionId, u.posicion]));

  doc.save();
  doc.rect(x, y, ancho, alto).clip();
  (doc as unknown as DocConImagenes).image(imagen, x, y, { width: ancho, height: alto });
  if (conAura(leyenda)) {
    mapaDeCalor(
      doc,
      plano.irradiacion.flatMap((h) => {
        const posicion = posiciones.get(h.estacionId);
        return posicion ? [{ ...h, centro: a(posicion) }] : [];
      }),
      ESCALA_SOBRE_IMAGEN,
    );
  }
  estacionesEn(
    doc,
    plano.estaciones.flatMap((est) => {
      const posicion = posiciones.get(est.estacion.id);
      return posicion ? [{ estacion: est.estacion, centro: a(posicion) }] : [];
    }),
    ESCALA_SOBRE_IMAGEN,
    leyenda,
  );
  doc.restore();
  doc.save().rect(x, y, ancho, alto).lineWidth(0.6).strokeColor(COLOR_LINEA).stroke().restore();
  return alto;
}

type IrradiacionDibujada = PlanoReporteRoedores['irradiacion'][number] & { centro: Punto };

/**
 * Mapa de calor (§5.4): cada estación con aura irradia un halo que se desvanece con la distancia; donde dos se
 * superponen el color se intensifica. `escala` pasa el radio (unidades del plano) a puntos.
 */
function mapaDeCalor(doc: Doc, irradiacion: readonly IrradiacionDibujada[], escala: number): void {
  for (const h of irradiacion) {
    if (h.colorAura === 'SIN_COLOR') continue;
    const color = COLORES_AURA[h.colorAura];
    const c = h.centro;
    const radio = h.radio * escala;
    const gradiente = doc.radialGradient(c.x, c.y, 0, c.x, c.y, radio);
    gradiente.stop(0, color, h.intensidad);
    gradiente.stop(1, color, 0);
    doc.circle(c.x, c.y, radio).fill(gradiente);
  }
}

/** El reporte anterior a GAF-102 siempre dibuja el aura; con la leyenda de GAFER, solo si se congeló con ella. */
function conAura(leyenda: Leyenda): boolean {
  return leyenda === null || leyenda.aura;
}

/**
 * Ícono de cada estación con su número. Con la leyenda de GAFER (GAF-102): triángulo del color del tipo de dispositivo y
 * círculo del color del estado en la visita, con el halo del aura si el reporte la lleva. Antes: forma por tipo de
 * estación, borde por la última inspección y halo de aura.
 */
function estacionesEn(
  doc: Doc,
  estaciones: ReadonlyArray<{ estacion: EstacionReporteRoedores['estacion']; centro: Punto }>,
  k: number,
  leyenda: Leyenda,
): void {
  if (leyenda) {
    for (const { estacion, centro } of estaciones) marcadorGafer(doc, estacion, centro, k, leyenda.aura);
    return;
  }
  for (const { estacion, centro: c } of estaciones) {
    if (estacion.colorAura !== 'SIN_COLOR') {
      doc.save().circle(c.x, c.y, RADIO_AURA * k).fillOpacity(OPACIDAD_HALO).fill(COLORES_AURA[estacion.colorAura]).restore();
    }
    doc.save();
    formaEstacion(doc, c, RADIO_ESTACION * k, estacion.tipoEstacion);
    doc.lineWidth(2 * k).fillAndStroke(PAPEL, COLORES_ICONO[estacion.colorIcono]);
    doc.restore();
    const tamano = Math.max(6, 8 * k);
    doc.font('Helvetica-Bold').fontSize(tamano).fillColor(TINTA);
    doc.text(String(estacion.numero), c.x - 15, c.y - tamano / 2 + 0.5, { width: 30, align: 'center', lineBreak: false });
  }
}

/**
 * Fondo de un plano sin imagen (o cuya imagen no se pudo leer): la cuadrícula de 32 unidades, igual que el lienzo web.
 * Los planos con imagen (GAF-101) se dibujan en `mapaConImagen`.
 */
function fondoDelPlano(doc: Doc, e: Escala): void {
  doc.save().lineWidth(0.5).strokeColor(COLOR_CUADRICULA).strokeOpacity(0.5);
  for (let x = e.minX; x <= e.maxX; x += TAMANO_CUADRICULA) {
    const a = e.a({ x, y: e.minY });
    const b = e.a({ x, y: e.maxY });
    doc.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke();
  }
  for (let y = e.minY; y <= e.maxY; y += TAMANO_CUADRICULA) {
    const a = e.a({ x: e.minX, y });
    const b = e.a({ x: e.maxX, y });
    doc.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke();
  }
  doc.restore();
}

/** Triángulo equilátero con la punta hacia arriba, centrado en `c`; `radio` es la distancia del centro a cada vértice. */
function triangulo(doc: Doc, c: Punto, radio: number): Doc {
  const lado = radio * Math.sin(Math.PI / 3);
  return doc.polygon([c.x, c.y - radio], [c.x + lado, c.y + radio / 2], [c.x - lado, c.y + radio / 2]);
}

/** Marcador de la leyenda de GAFER: triángulo (tipo de dispositivo) con el círculo (estado) inscrito y el número. */
function marcadorGafer(doc: Doc, estacion: EstacionReporteRoedores['estacion'], c: Punto, k: number, aura: boolean): void {
  const radio = RADIO_MARCADOR * k;
  if (aura && estacion.colorAura !== 'SIN_COLOR') {
    doc.save().circle(c.x, c.y, RADIO_AURA_MARCADOR * k).fillOpacity(OPACIDAD_HALO).fill(COLORES_AURA[estacion.colorAura]).restore();
  }
  doc.save();
  triangulo(doc, c, radio).lineJoin('round').lineWidth(0.8 * k).fillAndStroke(LEYENDA_TIPO_DISPOSITIVO[tipoDispositivoDeEstacion(estacion)].color, TINTA);
  doc.restore();
  doc.save();
  doc.circle(c.x, c.y, radio * PROPORCION_CIRCULO).lineWidth(0.6 * k).fillAndStroke(LEYENDA_ESTADO_VISITA[estadoVisitaDeEstacion(estacion)].color, TINTA);
  doc.restore();
  const tamano = Math.max(6, 7 * k);
  doc.font('Helvetica-Bold').fontSize(tamano).fillColor(TINTA);
  doc.text(String(estacion.numero), c.x - 15, c.y - tamano / 2 + 0.5, { width: 30, align: 'center', lineBreak: false });
}

/** Alto del recuadro de leyendas de GAFER: título y hasta 5 entradas por columna. */
const ALTO_LEYENDA_GAFER = 96;

/**
 * GAF-102: leyenda de GAFER con el tipo de dispositivo (triángulo) y el estado en la visita (círculo) por separado y, si
 * el reporte lleva aura, sus niveles. La trampa sin especificar solo figura si alguna estación la tiene.
 */
function leyendasGafer(doc: Doc, aura: boolean, conSinEspecificar: boolean): void {
  const alto = ALTO_LEYENDA_GAFER;
  if (doc.y + alto > BAJO_MARGEN) doc.addPage();
  const y = doc.y;
  const columnas = aura ? 3 : 2;
  const ancho = (ANCHO_UTIL - 10 * (columnas - 1)) / columnas;
  const xs = Array.from({ length: columnas }, (_, i) => MARGEN + i * (ancho + 10));
  for (const x of xs) doc.save().rect(x, y, ancho, alto).fill(COLOR_FONDO).restore();

  const tituloDe = (x: number, texto: string) => {
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO);
    doc.text(texto, x + 8, y + 7, { width: ancho - 16, lineBreak: false });
  };
  const entrada = (x: number, fila: number, dibujar: (c: Punto) => void, texto: string) => {
    const c = { x: x + 16, y: y + 28 + fila * 13.5 };
    doc.save();
    dibujar(c);
    doc.restore();
    doc.font('Helvetica').fontSize(7.5).fillColor(COLOR_TEXTO).text(texto, c.x + 11, c.y - 3.5, { width: ancho - 35, lineBreak: false });
  };

  const tipos: TipoDispositivo[] = [...TIPOS_DISPOSITIVO, ...(conSinEspecificar ? (['TRAMPA_SIN_ESPECIFICAR'] as const) : [])];
  tituloDe(xs[0], 'Tipo de dispositivo (triángulo)');
  tipos.forEach((t, i) =>
    entrada(xs[0], i, (c) => triangulo(doc, c, 6).lineJoin('round').lineWidth(0.6).fillAndStroke(LEYENDA_TIPO_DISPOSITIVO[t].color, TINTA), LEYENDA_TIPO_DISPOSITIVO[t].texto),
  );

  tituloDe(xs[1], 'Estado en la visita (círculo)');
  ESTADOS_VISITA.forEach((e: EstadoVisitaEstacion, i) =>
    entrada(xs[1], i, (c) => doc.circle(c.x, c.y, 4.5).lineWidth(0.6).fillAndStroke(LEYENDA_ESTADO_VISITA[e].color, TINTA), LEYENDA_ESTADO_VISITA[e].texto),
  );

  if (aura) {
    tituloDe(xs[2], 'Aura: tendencia de consumo');
    NIVELES.forEach((nivel, i) =>
      entrada(
        xs[2],
        i,
        (c) => {
          if (nivel === 'SIN_COLOR') doc.circle(c.x, c.y, 5).dash(1.5, { space: 1.5 }).lineWidth(0.8).stroke(COLOR_SUAVE);
          else doc.circle(c.x, c.y, 5).fillOpacity(0.6).fill(COLORES_AURA[nivel]);
        },
        nivel === 'SIN_COLOR' ? 'Sin aura' : `${TEXTO_AURA[nivel]}${nivel === 'ROJO' ? ' (consumo sostenido)' : ''}`,
      ),
    );
  }
  doc.x = MARGEN;
  doc.y = y + alto + 10;
}

/** Círculo para cebo raticida, cuadrado para otro tipo de trampa (§5.2). */
function formaEstacion(doc: Doc, c: Punto, radio: number, tipo: TipoEstacion): void {
  if (tipo === 'CEBO_RATICIDA') doc.circle(c.x, c.y, radio);
  else doc.rect(c.x - radio, c.y - radio, radio * 2, radio * 2);
}

/** Las dos capas del mapa se explican por separado: el ícono (última inspección) y el aura (tendencia). */
function leyendas(doc: Doc): void {
  const alto = 74;
  if (doc.y + alto > BAJO_MARGEN) doc.addPage();
  const y = doc.y;
  const ancho = (ANCHO_UTIL - 10) / 2;
  for (const x of [MARGEN, MARGEN + ancho + 10]) {
    doc.save().rect(x, y, ancho, alto).fill(COLOR_FONDO).restore();
  }

  // Ícono
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO);
  doc.text('Ícono: estado de la última inspección', MARGEN + 8, y + 7, { width: ancho - 16, lineBreak: false });
  const entradaIcono = (fila: number, columna: number, dibujar: (c: Punto) => void, texto: string) => {
    const cx = MARGEN + 16 + columna * (ancho / 2 - 12);
    const cy = y + 28 + fila * 18;
    doc.save();
    dibujar({ x: cx, y: cy });
    doc.restore();
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_TEXTO).text(texto, cx + 12, cy - 4, { width: ancho / 2 - 18, lineBreak: false });
  };
  entradaIcono(0, 0, (c) => doc.circle(c.x, c.y, 5).lineWidth(1.8).fillAndStroke(PAPEL, COLORES_ICONO.VERDE), 'Verde: sin consumo');
  entradaIcono(1, 0, (c) => doc.circle(c.x, c.y, 5).lineWidth(1.8).fillAndStroke(PAPEL, COLORES_ICONO.ROJO), 'Rojo: con consumo');
  entradaIcono(0, 1, (c) => doc.circle(c.x, c.y, 5).lineWidth(1.2).fillAndStroke(PAPEL, TINTA), 'Círculo: cebo raticida');
  entradaIcono(1, 1, (c) => doc.rect(c.x - 5, c.y - 5, 10, 10).lineWidth(1.2).fillAndStroke(PAPEL, TINTA), 'Cuadrado: trampa mecánica');

  // Aura
  const xa = MARGEN + ancho + 10;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO);
  doc.text('Aura: tendencia de las últimas 4 inspecciones', xa + 8, y + 7, { width: ancho - 16, lineBreak: false });
  const paso = (ancho - 16) / NIVELES.length;
  NIVELES.forEach((nivel, i) => {
    const cx = xa + 8 + paso * i + 7;
    const cy = y + 30;
    doc.save();
    if (nivel === 'SIN_COLOR') doc.circle(cx, cy, 6).dash(1.5, { space: 1.5 }).lineWidth(0.8).stroke(COLOR_SUAVE);
    else doc.circle(cx, cy, 6).fill(COLORES_AURA[nivel]);
    doc.restore();
    doc.font('Helvetica').fontSize(7.5).fillColor(COLOR_TEXTO).text(TEXTO_AURA[nivel], cx + 9, cy - 4, { width: paso - 18, lineBreak: false });
  });
  doc.font('Helvetica-Oblique').fontSize(7).fillColor(COLOR_SUAVE);
  doc.text('Sube o baja un nivel por visita. El halo irradia y se intensifica donde hay estaciones cercanas.', xa + 8, y + 44, {
    width: ancho - 16,
  });
  doc.x = MARGEN;
  doc.y = y + alto + 10;
}

// ---------------------------------------------------------------------------
// Utilidades de texto y tablas
// ---------------------------------------------------------------------------

type Celda = string | { texto: string; color?: string; span?: number };

interface Columna {
  titulo: string;
  ancho: number;
  /** Muestra de color junto al título (columnas del aura). */
  color?: string;
}

function titulo(doc: Doc, texto: string): void {
  if (doc.y + 40 > BAJO_MARGEN) doc.addPage();
  else doc.y += 10;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLOR_TEXTO).text(texto, MARGEN, doc.y, { width: ANCHO_UTIL });
  doc.moveDown(0.3);
}

function nota(doc: Doc, texto: string): void {
  doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLOR_SUAVE).text(texto, MARGEN, doc.y, { width: ANCHO_UTIL });
}

function tabla(doc: Doc, columnas: Columna[], filas: Celda[][]): void {
  const anchos = columnas.map((c) => c.ancho * ANCHO_UTIL);
  const cabecera = () => {
    doc.font('Helvetica-Bold').fontSize(7.5);
    const alto = Math.max(...columnas.map((c, i) => doc.heightOfString(c.titulo, { width: anchos[i] - 6 }))) + 8;
    const y = doc.y;
    doc.save().rect(MARGEN, y, ANCHO_UTIL, alto).fill(COLOR_FONDO).restore();
    let x = MARGEN;
    columnas.forEach((c, i) => {
      if (c.color) doc.save().rect(x + 3, y + 4, 3, alto - 8).fill(c.color).restore();
      doc.fillColor(COLOR_TEXTO).text(c.titulo, x + (c.color ? 9 : 3), y + 4, { width: anchos[i] - (c.color ? 12 : 6) });
      x += anchos[i];
    });
    doc.y = y + alto;
  };
  cabecera();
  for (const fila of filas) {
    doc.font('Helvetica').fontSize(8);
    const celdas = fila.map((celda) => (typeof celda === 'string' ? { texto: celda } : celda));
    const anchosFila: number[] = [];
    let columna = 0;
    for (const celda of celdas) {
      const span = celda.span ?? 1;
      anchosFila.push(anchos.slice(columna, columna + span).reduce((a, b) => a + b, 0));
      columna += span;
    }
    const alto = Math.max(...celdas.map((c, i) => doc.heightOfString(c.texto || ' ', { width: anchosFila[i] - (c.color ? 14 : 6) }))) + 6;
    if (doc.y + alto > BAJO_MARGEN) {
      doc.addPage();
      cabecera();
      doc.font('Helvetica').fontSize(8);
    }
    const y = doc.y;
    let x = MARGEN;
    celdas.forEach((c, i) => {
      if (c.color) doc.save().rect(x + 3, y + 4, 7, 7).fill(c.color).restore();
      doc.fillColor(COLOR_TEXTO).text(c.texto, x + (c.color ? 14 : 3), y + 3, { width: anchosFila[i] - (c.color ? 17 : 6) });
      x += anchosFila[i];
    });
    doc.save().moveTo(MARGEN, y + alto).lineTo(MARGEN + ANCHO_UTIL, y + alto).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
}

function numerarPaginas(doc: Doc, codigo: string): void {
  const rango = doc.bufferedPageRange();
  for (let i = 0; i < rango.count; i++) {
    doc.switchToPage(rango.start + i);
    // Se baja el margen inferior a 0: escribir en el pie no debe disparar un salto de página.
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_SUAVE);
    doc.text(codigo, MARGEN, ALTO_PAGINA - 35, { width: ANCHO_UTIL / 2, align: 'left', lineBreak: false });
    doc.text(`Reporte de roedores · página ${i + 1} de ${rango.count}`, MARGEN + ANCHO_UTIL / 2, ALTO_PAGINA - 35, {
      width: ANCHO_UTIL / 2,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = margenInferior;
  }
}

/** AAAA-MM-DD → dd/mm/aaaa. */
function fecha(valor: string): string {
  const [a, m, d] = valor.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

/** Fecha (dd/mm/aaaa) de un instante ISO en hora de Lima (UTC-5, sin horario de verano). */
function fechaLima(iso: string): string {
  return fecha(new Date(new Date(iso).getTime() - 5 * 60 * 60 * 1000).toISOString());
}

function gramos(valor: number | undefined): string {
  return valor === undefined ? SIN_DATO : `${valor} g`;
}
