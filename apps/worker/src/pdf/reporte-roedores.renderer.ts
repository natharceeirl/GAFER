import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { AccionCorrectivaPendiente, DatosInformePdf, FotoPdf, PdfRendererPort } from '@gafer/api';
import {
  EstadoVisitaEstacionSchema,
  LEYENDA_ESTADO_VISITA,
  LEYENDA_TIPO_DISPOSITIVO,
  PorcentajeConsumoSchema,
  TIPOS_DISPOSITIVO,
  estadoVisitaDeEstacion,
  grillaDeCalor,
  radioDeCalor,
  rasterizarCalor,
  tipoDispositivoDeEstacion,
  type FocoCalor,
  type PaletaCalor,
} from '@gafer/contracts';
import type {
  CeldaHistorialConsumo,
  ColorAura,
  ColorIcono,
  EstacionReporteRoedores,
  EstadisticasReporteRoedores,
  EstadoVisitaEstacion,
  HistorialConsumoPlano,
  ImagenPlanoReporteRoedores,
  InspeccionRegistrada,
  PlanoReporteRoedores,
  PosicionEnImagen,
  Punto,
  ReporteRoedores,
  TendenciaAura,
  TipoDispositivo,
  TipoEstacion,
} from '@gafer/contracts';
import { abrirLogo, cargarLogoGafer, dibujarLogo, type LogoAbierto } from './logo-gafer';
import { CEBOS_DRT } from './etiquetas-cebo';
import { pngRgba } from './png-rgba';
import { barraDeProgreso, barrasHorizontales, graficoDeLinea, graficoDeTorta, ALTO_BARRA, type PorcionTorta } from './reporte-roedores-graficos';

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
/** Los mismos colores del aura, como componentes para el mapa de calor. */
const PALETA_CALOR_PDF: PaletaCalor = {
  VERDE: rgb(COLORES_AURA.VERDE),
  AMARILLO: rgb(COLORES_AURA.AMARILLO),
  NARANJA: rgb(COLORES_AURA.NARANJA),
  ROJO: rgb(COLORES_AURA.ROJO),
};
function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
export const COLORES_ICONO: Record<ColorIcono, string> = { VERDE: '#056138', ROJO: '#9c2c21' };

const TINTA = '#0f1110';
const COLOR_TEXTO = '#1f2933';
const COLOR_SUAVE = '#6b7280';
const COLOR_LINEA = '#9aa5b1';
const COLOR_FONDO = '#eef1f4';
const COLOR_CUADRICULA = '#b9b2a8';
const PAPEL = '#ffffff';

const ANCHO_PAGINA = 595.28;
const MARGEN = 40;
const ANCHO_UTIL = ANCHO_PAGINA - MARGEN * 2;
const MARGENES = { top: MARGEN, bottom: MARGEN + 20, left: MARGEN, right: MARGEN };
const ALTO_MAPA = 330;

/** Ancho útil y límite inferior de la hoja actual: la hoja del plano puede ser A4 horizontal o A3 (§6.2). */
function anchoUtil(doc: Doc): number {
  return doc.page.width - MARGEN * 2;
}
function bajoMargen(doc: Doc): number {
  return doc.page.height - MARGEN - 20;
}

/** Mismas medidas que el lienzo web, en unidades del plano. */
const TAMANO_CUADRICULA = 32;
const RADIO_ESTACION = 10;
/** Puntos del PDF por celda del mapa de calor: el campo es suave y el visor lo estira con suavizado. */
const PUNTOS_POR_CELDA_CALOR = 1.5;
/** Etiqueta del contenido marcado que envuelve la imagen del mapa de calor. */
export const MARCA_MAPA_DE_CALOR = 'MapaDeCalor';
const MAXIMO_CELDAS_CALOR = 400;
/** GAF-102: marcador de la leyenda de GAFER, en unidades del plano (igual que el lienzo web). */
const RADIO_MARCADOR = 16;
/** Radio del círculo de estado respecto del triángulo: queda inscrito (toca sus lados). */
const PROPORCION_CIRCULO = 0.5;
/**
 * Sobre la imagen del plano (GAF-101) no hay escala del terreno: como en la web, la estación mide lo mismo con
 * cualquier imagen. Una unidad del plano se dibuja como un píxel CSS (0,75 pt): la estación queda del tamaño de la web
 * (22 px).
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
const TEXTO_TENDENCIA: Record<TendenciaAura, string> = { SUBE: 'Sube', BAJA: 'Baja', IGUAL: 'Igual' };
const CARGOS: Record<string, string> = {
  SUPERVISOR: 'Supervisor de Operaciones',
  ADMINISTRADOR: 'Administrador',
  TECNICO_OPERADOR: 'Técnico Operador',
};
const SIN_DATO = '—';
/** Spec §6.2: el reporte lleva hasta 12 fotografías. */
export const MAX_FOTOS_REPORTE = 12;
const FOTOS_POR_HOJA = 6;
const SIN_ESTADISTICAS = 'No disponible: este reporte se generó antes de incluir las estadísticas para el cliente.';

/**
 * Spec §6.2: la hoja del plano va en A4 horizontal o en A3 según el tamaño del local; el resto, en A4 vertical.
 * Regla: un plano con más de 50 estaciones (el máximo es 100) va en A3; la orientación sigue la proporción del plano
 * (imagen de fondo o contorno con sus estaciones): horizontal si es al menos 1,2 veces más ancho que alto.
 */
export function formatoDeHojaDelPlano(aspecto: number, estaciones: number): { size: 'A4' | 'A3'; layout: 'portrait' | 'landscape' } {
  return { size: estaciones > 50 ? 'A3' : 'A4', layout: aspecto >= 1.2 ? 'landscape' : 'portrait' };
}

/**
 * Reporte de Inspección de Roedores (GAF-63, spec §6.2) con pdfkit, dibujado en vectores (sin navegador). Secciones:
 * encabezado; 1. datos de la inspección (con el resumen de estaciones); 2. mapa murino dinámico de cada plano en su
 * propia hoja (A4 horizontal o A3 según el plano), con el mapa de calor y las leyendas por capa; 3. insumos utilizados;
 * 4. personal; 5. historial de consumos (tabla de calor y detalle de las últimas inspecciones); 6. tabla resumen por
 * estación; 7. estadísticas para el cliente (§10.2); 8. observaciones y recomendaciones; 9. fotografías; cierre con
 * las firmas del técnico responsable y del Director Técnico.
 *
 * El mapa y las estadísticas salen solo de los datos congelados al crear el reporte (`datos.reporteRoedores`), nunca
 * del mapa vivo; lo registrado en campo (técnicos, condiciones, observaciones, fotos y firmas) sale de la inspección de
 * la visita al emitir el PDF.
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
        margins: MARGENES,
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
        datosDeLaInspeccion(doc, datos, reporte);
        if (leyenda) resumenGafer(doc, reporte, leyenda.aura);
        else resumen(doc, reporte);
        reporte.planos.forEach((plano, i) => hojaDelPlano(doc, plano, datos.imagenesPlanos?.[plano.planoId], leyenda, i === 0));
        doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
        insumosUtilizados(doc, datos, reporte);
        personal(doc, datos);
        historialDeConsumos(doc, reporte);
        tablaResumenPorEstacion(doc, reporte, leyenda);
        estadisticasDeLaInspeccion(doc, datos, reporte, leyenda);
        observacionesYRecomendaciones(doc, datos);
        fotografias(doc, datos);
        cierre(doc, datos);
        numerarPaginas(doc, datos.documento.codigo);
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Encabezado, datos de la inspección y resumen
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
    : 'Aprobación: Pendiente de aprobación';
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

function ceboTexto(tipo: string | null | undefined): string {
  return tipo ? (CEBOS_DRT[tipo] ?? tipo) : SIN_DATO;
}

/** HH:mm de una hora guardada como HH:mm o HH:mm:ss. */
function hora(valor: string | null | undefined): string | null {
  return valor ? valor.slice(0, 5) : null;
}

/** Técnicos que realizaron la inspección: el personal registrado y, si no hay, el técnico que firmó. */
function tecnicosDe(d: DatosInformePdf): string[] {
  const nombres = d.personal.map((p) => p.nombre);
  if (nombres.length > 0) return nombres;
  const tecnico = d.firmasInternas?.tecnico?.nombre;
  return tecnico ? [tecnico] : [];
}

/** Estaciones al cierre de la visita, en todos los planos registrados. */
function estacionesDelReporte(r: ReporteRoedores): EstacionReporteRoedores[] {
  return r.planos.flatMap((p) => p.estaciones);
}

/** Inspección de la estación en la visita del reporte (la última del historial, si es de ese día). */
function inspeccionDeLaVisita(e: EstacionReporteRoedores, r: ReporteRoedores): InspeccionRegistrada | undefined {
  const ultima = e.historial.at(-1);
  return ultima?.fecha === r.fechaVisita ? ultima : undefined;
}

/**
 * Situación actual, redactada como en los reportes de GAFER: cuántas estaciones se monitorearon, cuántas tuvieron
 * consumo y cuánto cebo se repuso.
 */
function situacionActual(r: ReporteRoedores): string[] {
  const estaciones = estacionesDelReporte(r);
  const conConsumo = estaciones.filter((e) => e.estacion.colorIcono === 'ROJO').length;
  const repuesto = (r.estadisticas?.insumos ?? []).reduce((s, i) => s + i.cantidadRepuestaGramos, 0);
  const frases = [`Se ejecutó el monitoreo de ${estaciones.length === 1 ? 'la estación' : `las ${estaciones.length} estaciones`} de control.`];
  frases.push(
    conConsumo === 0
      ? 'No se evidencia consumo de cebo en las estaciones de control.'
      : `Se evidencia consumo en ${conConsumo === 1 ? 'una estación' : `${conConsumo} estaciones`} de control.`,
  );
  if (repuesto > 0) frases.push(`Se repusieron ${formatoNumero(repuesto)} g de cebo en total.`);
  return frases;
}

/** Sección 1 (§6.2): técnico(s), fecha, hora, N° de visita acumulada, período y condiciones ambientales. */
function datosDeLaInspeccion(doc: Doc, d: DatosInformePdf, r: ReporteRoedores): void {
  titulo(doc, '1. Datos de la inspección');
  const e = r.estadisticas;
  const inicio = hora(d.inspeccion?.horaInicio);
  const fin = hora(d.inspeccion?.horaFin);
  const condiciones = d.registro?.condiciones;
  const textoCondiciones = condiciones
    ? [
        condiciones.temperatura && `Temperatura: ${condiciones.temperatura}`,
        condiciones.humedad && `Humedad: ${condiciones.humedad}`,
        condiciones.viento && `Viento: ${condiciones.viento}`,
      ].filter(Boolean)
    : [];
  const cumplimiento = e?.cumplimiento;
  const tecnicos = tecnicosDe(d);
  grilla(doc, [
    ['Técnico(s)', tecnicos.length > 0 ? tecnicos.join(', ') : SIN_DATO],
    ['Fecha de la visita', fecha(r.fechaVisita)],
    ['Hora', inicio ? `${inicio}${fin ? ` a ${fin}` : ''}` : SIN_DATO],
    ['N° de visita acumulada', e ? `${e.visitaAcumulada}${cumplimiento ? ` de ${cumplimiento.programadas} programadas` : ''}` : SIN_DATO],
    [
      'Período',
      cumplimiento?.desde && cumplimiento.hasta
        ? `Programa del ${fecha(cumplimiento.desde)} al ${fecha(cumplimiento.hasta)} · data del aura del ${fecha(r.periodo.desde)} al ${fecha(r.periodo.hasta)}`
        : `Data del aura del ${fecha(r.periodo.desde)} al ${fecha(r.periodo.hasta)}`,
    ],
    ['Condiciones ambientales', textoCondiciones.length > 0 ? textoCondiciones.join(' · ') : SIN_DATO],
  ]);
  doc.moveDown(0.4);
  subtitulo(doc, 'Situación actual');
  vinetas(doc, situacionActual(r));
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
// 2. Mapa Murino Dinámico: una hoja por plano
// ---------------------------------------------------------------------------

/** Proporción (ancho / alto) con que se dibuja el plano: la de su imagen de fondo o la de su contorno con estaciones. */
function aspectoDelPlano(plano: PlanoReporteRoedores, imagen: ImagenAbierta | null): number {
  if (plano.imagen && imagen) {
    const girada = (imagen.orientation ?? 1) > 4;
    return girada ? imagen.height / imagen.width : imagen.width / imagen.height;
  }
  const e = escalaDelPlano(plano, { x: 0, y: 0, ancho: 1000, alto: 1000 });
  return (e.maxX - e.minX) / (e.maxY - e.minY);
}

/**
 * Sección 2 (§6.2): el plano en su propia hoja, A4 horizontal o A3 según el plano (`formatoDeHojaDelPlano`), con el mapa
 * ocupando el espacio libre sobre sus leyendas. El dibujo del mapa (íconos, aura e irradiación) es el de siempre.
 */
function hojaDelPlano(doc: Doc, plano: PlanoReporteRoedores, bytesImagen: Buffer | undefined, leyenda: Leyenda, primero: boolean): void {
  const imagen = plano.imagen && bytesImagen ? abrirImagen(doc, bytesImagen) : null;
  const formato = formatoDeHojaDelPlano(aspectoDelPlano(plano, imagen), plano.estaciones.length);
  doc.addPage({ ...formato, margins: MARGENES });
  if (primero) {
    doc.font('Helvetica-Bold').fontSize(11).fillColor(COLOR_TEXTO).text('2. Mapa Murino Dinámico', MARGEN, doc.y, { width: anchoUtil(doc) });
    nota(
      doc,
      'Estaciones numeradas sobre el plano: el ícono muestra el estado de la última inspección y el aura, la tendencia de las ' +
        'últimas 4 inspecciones. Cada capa tiene su propia leyenda.',
    );
  }
  titulo(doc, `Plano: ${plano.nombre}`);
  const y = doc.y + 2;
  const altoLeyenda = leyenda ? ALTO_LEYENDA_GAFER : 74;
  const alto = Math.max(ALTO_MAPA, bajoMargen(doc) - y - altoLeyenda - 36);
  const marco = { x: MARGEN, y, ancho: anchoUtil(doc), alto };
  if (plano.imagen && imagen) {
    const dibujado = mapaConImagen(doc, plano, plano.imagen, imagen, marco, leyenda);
    doc.y = y + dibujado + 6;
    const ubicadas = new Set(plano.imagen.ubicaciones.map((u) => u.estacionId));
    const sinUbicar = plano.estaciones.filter((e) => !ubicadas.has(e.estacion.id)).map((e) => `E-${e.estacion.numero}`);
    if (sinUbicar.length > 0) nota(doc, `Estaciones sin ubicar en la imagen: ${sinUbicar.join(', ')}`);
  } else {
    mapa(doc, plano, marco, leyenda);
    doc.y = y + alto + 6;
    if (plano.imagen) nota(doc, 'Imagen del plano no disponible: las estaciones se muestran sobre la cuadrícula.');
  }
  doc.y += 4;
  if (leyenda) leyendasGafer(doc, leyenda.aura, plano.estaciones.some((e) => tipoDispositivoDeEstacion(e.estacion) === 'TRAMPA_SIN_ESPECIFICAR'));
  else leyendas(doc);
  if (plano.estaciones.length === 0) nota(doc, 'El plano no tiene estaciones al cierre de la visita.');
}

// ---------------------------------------------------------------------------
// 3. Insumos, 4. Personal
// ---------------------------------------------------------------------------

/**
 * Sección 3 (§6.2): rodenticida, lote, vencimiento y cantidad total repuesta en las estaciones de la visita. Si las
 * estaciones no registran cebo, los lotes del acta DRT; además, los productos declarados al cerrar la inspección.
 */
function insumosUtilizados(doc: Doc, d: DatosInformePdf, r: ReporteRoedores): void {
  titulo(doc, '3. Insumos utilizados');
  const insumos = r.estadisticas?.insumos ?? [];
  const control = d.registro?.controlRoedores;
  if (insumos.length > 0) {
    const filas: Celda[][] = insumos.map((i) => [
      ceboTexto(i.rodenticida),
      i.lote ?? SIN_DATO,
      i.vencimiento ? fecha(i.vencimiento) : SIN_DATO,
      String(i.estaciones),
      `${formatoNumero(i.cantidadRepuestaGramos)} g`,
    ]);
    if (insumos.length > 1) {
      filas.push([
        'Total',
        '',
        '',
        String(insumos.reduce((s, i) => s + i.estaciones, 0)),
        `${formatoNumero(insumos.reduce((s, i) => s + i.cantidadRepuestaGramos, 0))} g`,
      ]);
    }
    tabla(
      doc,
      [
        { titulo: 'Rodenticida', ancho: 0.34 },
        { titulo: 'Lote', ancho: 0.18 },
        { titulo: 'Vencimiento', ancho: 0.16 },
        { titulo: 'Estaciones', ancho: 0.12 },
        { titulo: 'Cantidad total repuesta', ancho: 0.2 },
      ],
      filas,
    );
  } else if (control?.lotes?.length) {
    tabla(
      doc,
      [
        { titulo: 'Rodenticida', ancho: 0.34 },
        { titulo: 'Lote', ancho: 0.22 },
        { titulo: 'Vencimiento', ancho: 0.2 },
        { titulo: 'Cebos repuestos', ancho: 0.24 },
      ],
      control.lotes.map((l, i) => [
        control.tipoCeboOtro ?? control.tipoCeboEtiqueta ?? ceboTexto(control.tipoCebo),
        l.lote,
        l.vencimiento ? fecha(l.vencimiento) : SIN_DATO,
        i === 0 && control.cebosRepuestos !== null ? String(control.cebosRepuestos) : SIN_DATO,
      ]),
    );
  } else {
    nota(doc, r.estadisticas ? 'No se registró cebo en las estaciones inspeccionadas en la visita.' : SIN_ESTADISTICAS);
  }
  if (d.insumos.length > 0) {
    subtitulo(doc, 'Productos declarados al cierre de la inspección');
    tabla(
      doc,
      [
        { titulo: 'Producto', ancho: 0.3 },
        { titulo: 'Registro DIGESA', ancho: 0.18 },
        { titulo: 'Lote', ancho: 0.16 },
        { titulo: 'Vencimiento', ancho: 0.16 },
        { titulo: 'Cantidad', ancho: 0.2 },
      ],
      d.insumos.map((i) => [i.producto, i.registroDigesa || SIN_DATO, i.lote ?? SIN_DATO, i.vencimiento ? fecha(i.vencimiento) : SIN_DATO, i.cantidad ?? SIN_DATO]),
    );
  }
}

/** Sección 4 (§6.2): nombre y cargo del técnico(s) que realizó la inspección. */
function personal(doc: Doc, d: DatosInformePdf): void {
  titulo(doc, '4. Personal');
  if (d.personal.length === 0) {
    nota(doc, 'La visita no tiene una inspección con personal registrado.');
    return;
  }
  tabla(
    doc,
    [
      { titulo: 'N°', ancho: 0.08 },
      { titulo: 'Nombre', ancho: 0.52 },
      { titulo: 'Cargo', ancho: 0.4 },
    ],
    d.personal.map((p, i) => [String(i + 1), p.nombre, CARGOS[p.cargo] ?? p.cargo]),
  );
}

// ---------------------------------------------------------------------------
// 5. Historial de consumos, 6. Tabla resumen por estación
// ---------------------------------------------------------------------------

/** Colores de la tabla de calor por nivel de consumo (más intenso = más consumo). */
const CALOR = {
  SIN_CONSUMO: '#d7efdd',
  P25: '#fbe7a1',
  P50: '#f6c48a',
  P75: '#ee9a7a',
  P100: '#c8473a',
  SIN_INSPECCION: '#e5e7eb',
  INSTALADA: '#dbe9f6',
} as const;

function celdaDeCalor(celda: CeldaHistorialConsumo | null): Celda {
  if (!celda) return { texto: '', fondo: undefined };
  switch (celda.estado) {
    case 'INSTALADA':
      return { texto: 'Instalada', fondo: CALOR.INSTALADA };
    case 'SIN_INSPECCION':
      return { texto: 'Sin insp.', fondo: CALOR.SIN_INSPECCION };
    case 'SIN_CONSUMO':
      return { texto: celda.porcentaje !== undefined ? `${celda.porcentaje}%` : 'No', fondo: CALOR.SIN_CONSUMO };
    default: {
      const p = celda.porcentaje;
      const fondo = p === undefined ? CALOR.P75 : p >= 100 ? CALOR.P100 : p >= 75 ? CALOR.P75 : p >= 50 ? CALOR.P50 : p > 0 ? CALOR.P25 : CALOR.SIN_CONSUMO;
      return { texto: p !== undefined ? `${p}%` : 'Sí', fondo, claro: fondo === CALOR.P100 };
    }
  }
}

function tablaDeCalor(doc: Doc, h: HistorialConsumoPlano): void {
  const columnas = h.visitas.length;
  const anchoEstacion = 0.16;
  const anchoVisita = columnas > 0 ? (1 - anchoEstacion) / columnas : 0;
  tabla(
    doc,
    [{ titulo: 'Estación', ancho: anchoEstacion }, ...h.visitas.map((v) => ({ titulo: fecha(v.fecha), ancho: anchoVisita }))],
    h.filas.map((f) => [`E-${f.numero}`, ...f.celdas.map(celdaDeCalor)]),
  );
}

function leyendaDeCalor(doc: Doc): void {
  const entradas: Array<[string, string]> = [
    ['Sin consumo', CALOR.SIN_CONSUMO],
    ['25%', CALOR.P25],
    ['50%', CALOR.P50],
    ['75%', CALOR.P75],
    ['100%', CALOR.P100],
    ['Sin inspección', CALOR.SIN_INSPECCION],
    ['Instalada', CALOR.INSTALADA],
  ];
  asegurar(doc, 16);
  const y = doc.y + 2;
  let x = MARGEN;
  doc.font('Helvetica').fontSize(7.5);
  for (const [texto, color] of entradas) {
    doc.save().rect(x, y, 9, 9).fill(color).restore();
    doc.save().rect(x, y, 9, 9).lineWidth(0.3).strokeColor(COLOR_LINEA).stroke().restore();
    doc.fillColor(COLOR_TEXTO).text(texto, x + 12, y + 1, { lineBreak: false });
    x += 12 + doc.widthOfString(texto) + 12;
  }
  doc.x = MARGEN;
  doc.y = y + 14;
}

/**
 * Sección 5 (§6.2 / §10.2): tabla de calor con las estaciones en filas y las últimas visitas en columnas, coloreada por
 * nivel de consumo; luego el detalle de las últimas 4 inspecciones de cada estación (cebo, consumo, estado y notas).
 */
function historialDeConsumos(doc: Doc, r: ReporteRoedores): void {
  titulo(doc, '5. Historial de consumos');
  const calor = r.estadisticas?.historialConsumo;
  if (calor) {
    nota(doc, 'Consumo de cada estación en las últimas visitas del plano. Celda vacía: la estación aún no estaba instalada.');
    doc.moveDown(0.3);
    for (const h of calor) {
      if (calor.length > 1) subtitulo(doc, `Plano: ${h.nombre}`);
      tablaDeCalor(doc, h);
    }
    leyendaDeCalor(doc);
  } else {
    nota(doc, SIN_ESTADISTICAS);
  }
  for (const plano of r.planos) {
    subtitulo(doc, `Historial de consumo (últimas 4 inspecciones por estación)${r.planos.length > 1 ? ` · ${plano.nombre}` : ''}`);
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
}

function celdaAura(aura: ColorAura): Celda {
  return { texto: TEXTO_AURA[aura], color: aura === 'SIN_COLOR' ? undefined : COLORES_AURA[aura] };
}

/**
 * Sección 6 (§6.2 / §5.6): N° de estación, tipo, cebo, cantidad, porcentaje de consumo, estado en la visita, aura
 * actual y tendencia. Sin aura en el reporte (GAF-102), sin sus dos columnas.
 */
function tablaResumenPorEstacion(doc: Doc, r: ReporteRoedores, leyenda: Leyenda): void {
  titulo(doc, '6. Tabla resumen por estación');
  const aura = conAura(leyenda);
  for (const plano of r.planos) {
    if (r.planos.length > 1) subtitulo(doc, `Plano: ${plano.nombre}`);
    tabla(
      doc,
      [
        { titulo: 'Estación', ancho: 0.09 },
        { titulo: 'Tipo de estación', ancho: aura ? 0.15 : 0.2 },
        { titulo: 'Tipo de cebo', ancho: aura ? 0.15 : 0.2 },
        { titulo: 'Cantidad', ancho: 0.09 },
        { titulo: '% consumo', ancho: 0.1 },
        { titulo: leyenda ? 'Estado en la visita' : 'Ícono (última inspección)', ancho: aura ? 0.18 : 0.32 },
        ...(aura
          ? [
              { titulo: 'Aura actual', ancho: 0.13 },
              { titulo: 'Tendencia', ancho: 0.11 },
            ]
          : []),
      ],
      plano.estaciones.map((e) => filaResumenEstacion(e, r, leyenda, aura)),
    );
    if (plano.estaciones.length === 0) nota(doc, 'El plano no tiene estaciones al cierre de la visita.');
  }
}

function filaResumenEstacion(e: EstacionReporteRoedores, r: ReporteRoedores, leyenda: Leyenda, aura: boolean): Celda[] {
  const inspeccion = inspeccionDeLaVisita(e, r);
  const tipo = leyenda ? LEYENDA_TIPO_DISPOSITIVO[tipoDispositivoDeEstacion(e.estacion)] : { texto: TEXTO_TIPO[e.estacion.tipoEstacion], color: undefined };
  const estado: Celda = leyenda
    ? { texto: LEYENDA_ESTADO_VISITA[estadoVisitaDeEstacion(e.estacion)].texto, color: LEYENDA_ESTADO_VISITA[estadoVisitaDeEstacion(e.estacion)].color }
    : { texto: e.estacion.colorIcono === 'ROJO' ? 'Con consumo' : 'Sin consumo', color: COLORES_ICONO[e.estacion.colorIcono] };
  const sinInspeccion = estadoVisitaDeEstacion(e.estacion) === 'SIN_INSPECCION';
  const consumo = !inspeccion || sinInspeccion
    ? e.historial.length === 0
      ? 'Instalada'
      : SIN_DATO
    : inspeccion.porcentajeConsumo !== undefined
      ? `${inspeccion.porcentajeConsumo}%`
      : inspeccion.huboConsumo
        ? 'Sí'
        : '0%';
  return [
    `E-${e.estacion.numero}`,
    leyenda ? { texto: tipo.texto, color: tipo.color } : tipo.texto,
    ceboTexto(inspeccion?.tipoCebo),
    gramos(inspeccion?.cantidadGramos),
    consumo,
    estado,
    ...(aura ? [celdaAura(e.estacion.colorAura), e.tendencia ? TEXTO_TENDENCIA[e.tendencia] : SIN_DATO] : []),
  ];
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
    ceboTexto(h.tipoCebo),
    gramos(h.cantidadGramos),
    h.huboConsumo ? `Sí${h.porcentajeConsumo !== undefined ? ` (${h.porcentajeConsumo}%)` : ''}` : 'No',
    gramos(h.cantidadReposicion ?? h.cantidadRepuesta),
    h.estadoFisico ? estadoFisicoTexto(h) : SIN_DATO,
    h.observaciones ?? '',
  ]);
}

// ---------------------------------------------------------------------------
// 7. Estadísticas de la inspección (§10.2)
// ---------------------------------------------------------------------------

/**
 * Sección 7: los gráficos para el cliente de §10.2, calculados al crear el reporte con lo registrado en campo e
 * insertados al emitir el PDF aprobado: evolución por visita, mapa comparativo, consumo por zona, estado actual,
 * cumplimiento del programa y acciones correctivas pendientes. La tabla de calor va en la sección 5.
 */
function estadisticasDeLaInspeccion(doc: Doc, d: DatosInformePdf, r: ReporteRoedores, leyenda: Leyenda): void {
  // El título no queda solo al pie de la hoja: va con su primer gráfico.
  asegurar(doc, 230);
  titulo(doc, '7. Estadísticas de la inspección');
  const e = r.estadisticas;
  if (!e) {
    nota(doc, SIN_ESTADISTICAS);
    accionesPendientes(doc, d.accionesPendientes ?? []);
    return;
  }
  nota(doc, 'Calculadas automáticamente con lo registrado en campo. La tabla de calor del historial de consumo por estación figura en la sección 5.');

  subtitulo(doc, 'Evolución de actividad por visita', 170);
  nota(doc, 'Estaciones con consumo en cada visita del programa. Una tendencia a la baja indica que el programa funciona.');
  const alto = 140;
  asegurar(doc, alto);
  graficoDeLinea(
    doc,
    { x: MARGEN, y: doc.y + 4, ancho: ANCHO_UTIL, alto },
    e.evolucion.map((v) => ({ etiqueta: fecha(v.fecha).slice(0, 5) + '/' + v.fecha.slice(2, 4), valor: v.conConsumo })),
  );
  doc.y += alto + 10;

  mapaComparativo(doc, r, d, leyenda);
  graficoDeConsumo(doc, e, r.planos);
  estadoActual(doc, e, leyenda);
  cumplimientoDelPrograma(doc, e);
  accionesPendientes(doc, d.accionesPendientes ?? []);
}

/** Alto de cada mapa del comparativo (dos columnas). */
const ALTO_COMPARATIVO = 200;

/** §10.2: el plano de la visita anterior junto al actual, para ver la evolución de las zonas de actividad. */
function mapaComparativo(doc: Doc, r: ReporteRoedores, d: DatosInformePdf, leyenda: Leyenda): void {
  subtitulo(doc, 'Mapa murino comparativo', ALTO_COMPARATIVO + 40);
  for (const plano of r.planos) {
    const anterior = plano.anterior;
    if (!anterior) {
      nota(doc, `${r.planos.length > 1 ? `${plano.nombre}: ` : ''}primera visita del plano, no hay una visita anterior para comparar.`);
      continue;
    }
    asegurar(doc, ALTO_COMPARATIVO + 30);
    const ancho = (ANCHO_UTIL - 12) / 2;
    const y = doc.y + 14;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO);
    const prefijo = r.planos.length > 1 ? `${plano.nombre} · ` : '';
    doc.text(`${prefijo}Visita anterior: ${fecha(anterior.fecha)}`, MARGEN, y - 12, { width: ancho, lineBreak: false });
    doc.text(`${prefijo}Visita actual: ${fecha(r.fechaVisita)}`, MARGEN + ancho + 12, y - 12, { width: ancho, lineBreak: false });
    const previo: PlanoReporteRoedores = {
      ...plano,
      estaciones: anterior.estaciones.map((x) => ({ ...x, historial: [] })),
      irradiacion: anterior.irradiacion,
      imagen: anterior.imagen,
    };
    dibujarEnMarco(doc, previo, d.imagenesPlanosAnteriores?.[plano.planoId], { x: MARGEN, y, ancho, alto: ALTO_COMPARATIVO }, leyenda);
    dibujarEnMarco(doc, plano, d.imagenesPlanos?.[plano.planoId], { x: MARGEN + ancho + 12, y, ancho, alto: ALTO_COMPARATIVO }, leyenda);
    doc.x = MARGEN;
    doc.y = y + ALTO_COMPARATIVO + 8;
  }
}

/** El mapa de un plano en un marco dado (sobre su imagen si se puede abrir; si no, sobre la cuadrícula). */
function dibujarEnMarco(doc: Doc, plano: PlanoReporteRoedores, bytes: Buffer | undefined, marco: Marco, leyenda: Leyenda): void {
  const imagen = plano.imagen && bytes ? abrirImagen(doc, bytes) : null;
  if (plano.imagen && imagen) mapaConImagen(doc, plano, plano.imagen, imagen, marco, leyenda);
  else mapa(doc, plano, marco, leyenda);
}

type ConsumoPorEstacion = NonNullable<EstadisticasReporteRoedores['consumoPorEstacion']>;

/**
 * Consumo por estación del reporte, si se calculó así (local de un solo plano). Los reportes congelados antes de
 * separar el campo traían las estaciones en `porZona`, con el porcentaje de consumo en `conConsumo` (1 = sin porcentaje).
 */
function detallePorEstacion(e: EstadisticasReporteRoedores, planos: readonly PlanoReporteRoedores[]): ConsumoPorEstacion | null {
  if (e.consumoPorEstacion) return e.consumoPorEstacion;
  if (planos.length !== 1 || !/^Estación #\d+$/.test(e.porZona[0]?.zona ?? '') || e.porZona[0].zona === planos[0].nombre) return null;
  return e.porZona.map(({ zona, estaciones, conConsumo }) => {
    const numero = /^Estación #(\d+)$/.exec(zona);
    const registrado = PorcentajeConsumoSchema.safeParse(conConsumo);
    return {
      numero: numero ? Number(numero[1]) : null,
      estaciones,
      peso: conConsumo,
      porcentajeConsumo: numero && registrado.success ? registrado.data : null,
    };
  });
}

function porcionDeEstacion({ numero, estaciones, peso, porcentajeConsumo }: ConsumoPorEstacion[number]): PorcionTorta {
  if (numero === null) {
    return { etiqueta: 'Otras estaciones', valor: peso, detalle: ` del total (${estaciones} ${estaciones === 1 ? 'estación' : 'estaciones'})` };
  }
  const registrado = porcentajeConsumo === null ? 'consumo sin porcentaje registrado' : `consumo registrado: ${porcentajeConsumo}%`;
  return { etiqueta: `Estación #${numero}`, valor: peso, detalle: ` del total (${registrado})` };
}

/**
 * §10.2 torta: cómo se reparte el consumo de la visita. Con varios planos, estaciones con consumo por zona (plano); con
 * uno solo, el consumo registrado en cada estación.
 */
function graficoDeConsumo(doc: Doc, e: EstadisticasReporteRoedores, planos: readonly PlanoReporteRoedores[]): void {
  const porEstacion = detallePorEstacion(e, planos);
  subtitulo(doc, porEstacion ? 'Porcentaje de consumo por estación' : 'Porcentaje de consumo por zona del local', 140);
  nota(
    doc,
    porEstacion
      ? 'Parte del consumo total de la visita que corresponde a cada estación. Entre paréntesis, el consumo registrado en la estación.'
      : 'Estaciones con consumo en la visita según la zona (plano) donde están.',
  );
  const alto = 110;
  asegurar(doc, alto);
  const dibujado = graficoDeTorta(
    doc,
    { x: MARGEN, y: doc.y + 4, ancho: ANCHO_UTIL, alto },
    porEstacion ? porEstacion.map(porcionDeEstacion) : e.porZona.map((z) => ({ etiqueta: z.zona, valor: z.conConsumo })),
  );
  if (dibujado) doc.y += alto + 8;
  else nota(doc, `Sin actividad en la visita: ninguna ${porEstacion ? 'estación' : 'zona'} registra consumo.`);
}

/** §10.2 barras horizontales: estaciones en verde y en rojo (consumo hoy) y por color del aura. */
function estadoActual(doc: Doc, e: EstadisticasReporteRoedores, leyenda: Leyenda): void {
  const conAuraEnReporte = conAura(leyenda);
  // Con la leyenda de GAFER (GAF-102) el estado de la visita reemplaza al ícono verde/rojo: se cuenta con sus colores.
  const barrasIcono = leyenda
    ? ESTADOS_VISITA.map((estado) => ({
        etiqueta: `${LEYENDA_ESTADO_VISITA[estado].texto}${estado === 'CON_ACTIVIDAD' ? ' (consumo hoy)' : ''}`,
        valor: e.estadoActual.porEstado[estado] ?? 0,
        color: LEYENDA_ESTADO_VISITA[estado].color,
      }))
    : [
        { etiqueta: 'Verde: sin consumo', valor: e.estadoActual.icono.VERDE ?? 0, color: COLORES_ICONO.VERDE },
        { etiqueta: 'Rojo: con consumo hoy', valor: e.estadoActual.icono.ROJO ?? 0, color: COLORES_ICONO.ROJO },
      ];
  const barrasAura = NIVELES.map((n) => ({ etiqueta: COLUMNA_AURA[n], valor: e.estadoActual.aura[n] ?? 0, color: n === 'SIN_COLOR' ? '#c4c9cf' : COLORES_AURA[n] }));
  subtitulo(doc, 'Estado actual de todas las estaciones', 60 + ALTO_BARRA * (barrasIcono.length + (conAuraEnReporte ? 5 : 0)));
  doc.font('Helvetica-Bold').fontSize(8).fillColor(COLOR_SUAVE).text(leyenda ? 'Por estado en la visita' : 'Por estado de la última inspección', MARGEN, doc.y);
  doc.y += barrasHorizontales(doc, MARGEN, doc.y + 3, ANCHO_UTIL, barrasIcono) + 8;
  if (conAuraEnReporte) {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLOR_SUAVE).text('Por color del aura', MARGEN, doc.y);
    doc.y += barrasHorizontales(doc, MARGEN, doc.y + 3, ANCHO_UTIL, barrasAura) + 8;
  }
  doc.x = MARGEN;
}

/** §10.2 barra de progreso: visitas realizadas vs programadas en el contrato. */
function cumplimientoDelPrograma(doc: Doc, e: EstadisticasReporteRoedores): void {
  subtitulo(doc, 'Cumplimiento del programa', 60);
  const c = e.cumplimiento;
  if (!c || c.programadas === 0) {
    nota(doc, 'El servicio no tiene visitas programadas registradas: no se puede calcular el cumplimiento.');
    return;
  }
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO);
  doc.text(
    `${c.realizadas} de ${c.programadas} visitas programadas realizadas${c.porcentaje !== null ? ` (${c.porcentaje}%)` : ''}` +
      (c.desde && c.hasta ? ` · programa del ${fecha(c.desde)} al ${fecha(c.hasta)}` : ''),
    MARGEN,
    doc.y,
    { width: ANCHO_UTIL },
  );
  barraDeProgreso(doc, { x: MARGEN, y: doc.y + 4, ancho: ANCHO_UTIL, alto: 14 }, c.realizadas, c.programadas);
  doc.y += 26;
}

/**
 * §10.2 lista: acciones correctivas pendientes del cliente. Regla (a confirmar con GAFER): recomendaciones dadas en
 * visitas anteriores del programa que se vuelven a recomendar en esta visita y no están marcadas como cumplidas.
 */
function accionesPendientes(doc: Doc, acciones: readonly AccionCorrectivaPendiente[]): void {
  subtitulo(doc, 'Acciones correctivas pendientes del cliente', 50);
  nota(doc, 'Recomendaciones dadas en visitas anteriores del programa que se vuelven a recomendar en esta visita y no figuran como cumplidas.');
  if (acciones.length === 0) {
    doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO).text('No hay recomendaciones de visitas anteriores pendientes.', MARGEN, doc.y + 2, { width: ANCHO_UTIL });
    return;
  }
  vinetas(
    doc,
    acciones.map((a) => `${a.recomendacion} (recomendada desde el ${fecha(a.desde)}; ${a.visitas} visitas)`),
  );
}

// ---------------------------------------------------------------------------
// 8. Observaciones, 9. Fotografías, cierre
// ---------------------------------------------------------------------------

/** Sección 8 (§6.2): observaciones puntuales y recomendaciones al cliente de la visita. */
function observacionesYRecomendaciones(doc: Doc, d: DatosInformePdf): void {
  titulo(doc, '8. Observaciones y recomendaciones');
  const o = d.observaciones;
  if (o.observaciones.length === 0 && o.recomendaciones.length === 0 && !o.observacionesCliente) {
    nota(doc, 'No se registraron observaciones ni recomendaciones en la visita.');
    return;
  }
  if (o.observaciones.length) {
    subtitulo(doc, 'Observaciones');
    vinetas(doc, o.observaciones);
  }
  if (o.recomendaciones.length) {
    subtitulo(doc, 'Recomendaciones');
    vinetas(doc, o.recomendaciones);
  }
  if (o.observacionesCliente) {
    subtitulo(doc, 'Observaciones del cliente');
    doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO).text(o.observacionesCliente, MARGEN, doc.y, { width: ANCHO_UTIL });
  }
}

/**
 * Sección 9 (§6.2): hasta 12 fotos de la inspección de la visita, 6 por hoja, con fecha y hora. Las fotos llegan
 * comprimidas desde la app (hasta 1 MB, decisión C15) y se dibujan reducidas a su celda.
 */
function fotografias(doc: Doc, d: DatosInformePdf): void {
  const fotos = d.fotos.slice(0, MAX_FOTOS_REPORTE);
  if (fotos.length === 0) {
    titulo(doc, '9. Fotografías');
    pendientes(doc, d.fotosPendientes ?? 0);
    nota(doc, 'La visita no tiene fotografías registradas.');
    return;
  }
  for (let inicio = 0; inicio < fotos.length; inicio += FOTOS_POR_HOJA) {
    doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
    titulo(doc, inicio === 0 ? '9. Fotografías' : '9. Fotografías (continuación)');
    if (inicio === 0) {
      pendientes(doc, d.fotosPendientes ?? 0);
      nota(doc, 'Estaciones críticas y daños encontrados en la visita.');
    }
    hojaDeFotos(doc, fotos.slice(inicio, inicio + FOTOS_POR_HOJA), inicio);
  }
  doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
}

function pendientes(doc: Doc, n: number): void {
  if (n <= 0) return;
  nota(doc, n === 1 ? '1 foto pendiente: registrada en campo, aún no llegaba al servidor al emitir este PDF.' : `${n} fotos pendientes: registradas en campo, aún no llegaban al servidor al emitir este PDF.`);
}

/** Cuadrícula de 2 × 3 en el espacio libre de la hoja. */
function hojaDeFotos(doc: Doc, fotos: FotoPdf[], desplazamiento: number): void {
  const separacion = 10;
  const y0 = doc.y + 4;
  const ancho = (ANCHO_UTIL - separacion) / 2;
  const alto = (bajoMargen(doc) - y0 - separacion * 2) / 3;
  fotos.forEach((foto, i) => {
    const x = MARGEN + (i % 2) * (ancho + separacion);
    const y = y0 + Math.floor(i / 2) * (alto + separacion);
    doc.save().rect(x, y, ancho, alto).lineWidth(0.5).strokeColor(COLOR_LINEA).stroke().restore();
    try {
      doc.image(foto.imagen, x + 4, y + 4, { fit: [ancho - 8, alto - 26], align: 'center', valign: 'center' });
    } catch {
      doc.font('Helvetica-Oblique').fontSize(8).fillColor(COLOR_SUAVE).text('(imagen no disponible)', x + 4, y + alto / 2 - 6, { width: ancho - 8, align: 'center' });
    }
    doc.save().rect(x, y + alto - 18, ancho, 18).fill(COLOR_FONDO).restore();
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLOR_TEXTO).text(`Foto ${desplazamiento + i + 1}`, x + 6, y + alto - 13, { width: ancho / 2, lineBreak: false });
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_SUAVE).text(`${fecha(foto.fecha)} ${foto.hora}`, x + ancho / 2, y + alto - 13, { width: ancho / 2 - 6, align: 'right', lineBreak: false });
  });
  doc.x = MARGEN;
}

const ALTO_FIRMA = 120;

/** Cierre (§6.2): firma del técnico responsable y del Director Técnico (configuración del sistema). */
function cierre(doc: Doc, d: DatosInformePdf): void {
  titulo(doc, 'Cierre');
  asegurar(doc, ALTO_FIRMA + 30);
  const tecnico = d.firmasInternas?.tecnico ?? null;
  const responsable = d.personal[0];
  const cajas = [
    {
      titulo: 'Técnico responsable',
      firma: tecnico?.firma ?? null,
      sinFirma: 'Sin firma del técnico registrada',
      lineas: [tecnico?.nombre ?? responsable?.nombre ?? SIN_DATO, tecnico?.cargo ?? (responsable ? CARGOS[responsable.cargo] ?? responsable.cargo : '')].filter(Boolean),
    },
    {
      titulo: 'Director Técnico',
      firma: d.director.firma,
      sinFirma: 'Firma del Director Técnico no configurada',
      lineas: [d.director.nombre || 'No configurado', `CIP ${d.director.cip || 'No configurado'}`],
    },
  ];
  const ancho = (ANCHO_UTIL - 20) / 2;
  const y = doc.y + 4;
  cajas.forEach((caja, i) => {
    const x = MARGEN + i * (ancho + 20);
    doc.save().rect(x, y, ancho, ALTO_FIRMA).lineWidth(0.5).strokeColor(COLOR_LINEA).stroke().restore();
    doc.save().rect(x, y, ancho, 16).fill(COLOR_FONDO).restore();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO).text(caja.titulo, x + 6, y + 4.5, { width: ancho - 12, align: 'center' });
    let dibujada = false;
    if (caja.firma) {
      try {
        doc.image(caja.firma, x + 12, y + 22, { fit: [ancho - 24, 50], align: 'center', valign: 'center' });
        dibujada = true;
      } catch {
        dibujada = false;
      }
    }
    if (!dibujada) doc.font('Helvetica-Oblique').fontSize(8).fillColor(COLOR_SUAVE).text(caja.sinFirma, x + 10, y + 40, { width: ancho - 20, align: 'center' });
    doc.save().moveTo(x + 14, y + 78).lineTo(x + ancho - 14, y + 78).lineWidth(0.5).strokeColor(COLOR_TEXTO).stroke().restore();
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_TEXTO).text(caja.lineas.join('\n'), x + 6, y + 83, { width: ancho - 12, align: 'center' });
  });
  doc.x = MARGEN;
  doc.y = y + ALTO_FIRMA + 8;
  if (d.aprobacion) {
    nota(doc, `Aprobado en el sistema por ${d.aprobacion.nombre ?? d.aprobacion.usuario} (${CARGOS[d.aprobacion.cargo] ?? d.aprobacion.cargo}) el ${fechaLima(d.aprobacion.fecha)}.`);
  }
}

// ---------------------------------------------------------------------------
// Dibujo del mapa (sin cambios: íconos, aura, irradiación y leyendas)
// ---------------------------------------------------------------------------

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
  if (cerrado) doc.save().polygon(...poligono).fillOpacity(0.12).fill(COLORES_AURA.VERDE).restore();
  // Mapa de calor (§5.4), recortado al terreno como en el lienzo web (sin terreno cerrado, al marco). La escala del
  // plano es su espacio de 0 a 1000 unidades llevado a puntos.
  if (conAura(leyenda)) {
    doc.save();
    if (cerrado) doc.polygon(...poligono).clip();
    mapaDeCalor(
      doc,
      plano.irradiacion.map((h) => ({ ...e.a(h.posicion), colorAura: h.colorAura })),
      plano.estaciones.map((est) => e.a(est.posicion)),
      marco,
      1000 * e.s,
    );
    doc.restore();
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
        return posicion ? [{ ...a(posicion), colorAura: h.colorAura }] : [];
      }),
      [...posiciones.values()].map(a),
      { x, y, ancho, alto },
      Math.sqrt(ancho * alto),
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

/**
 * Mapa de calor (§5.4), el mismo campo que la web y la app (`@gafer/contracts`): cada estación con aura aporta una
 * mancha gaussiana pesada por su nivel, las manchas se suman (el área entre estaciones próximas también se colorea) y la
 * intensidad baja con la distancia. El radio sigue la separación entre `posiciones` (todas las estaciones), en la escala
 * del plano. Se muestrea en una grilla sobre `area` y se inserta como imagen con transparencia, en puntos del PDF.
 */
function mapaDeCalor(doc: Doc, focos: readonly FocoCalor[], posiciones: readonly Punto[], area: Marco, escala: number): void {
  if (!focos.some((f) => f.colorAura !== 'SIN_COLOR') || area.ancho <= 0 || area.alto <= 0) return;
  const { columnas, filas } = grillaDeCalor(area.ancho, area.alto, PUNTOS_POR_CELDA_CALOR, MAXIMO_CELDAS_CALOR);
  const pixeles = rasterizarCalor({
    focos: focos.map((f) => ({ ...f, x: f.x - area.x, y: f.y - area.y })),
    radio: radioDeCalor(posiciones, escala),
    ancho: area.ancho,
    alto: area.alto,
    columnas,
    filas,
    paleta: PALETA_CALOR_PDF,
  });
  // Contenido marcado con su propia etiqueta: la capa se distingue de las imágenes del plano al leer el PDF.
  doc.markContent(MARCA_MAPA_DE_CALOR);
  doc.image(pngRgba(columnas, filas, pixeles), area.x, area.y, { width: area.ancho, height: area.alto });
  doc.endMarkedContent();
}

/** El reporte anterior a GAF-102 siempre dibuja el aura; con la leyenda de GAFER, solo si se congeló con ella. */
function conAura(leyenda: Leyenda): boolean {
  return leyenda === null || leyenda.aura;
}

/**
 * Ícono de cada estación con su número. Con la leyenda de GAFER (GAF-102): triángulo del color del tipo de dispositivo y
 * círculo del color del estado en la visita. Antes: forma por tipo de estación y borde por la última inspección. El aura
 * va en el mapa de calor, debajo.
 */
function estacionesEn(
  doc: Doc,
  estaciones: ReadonlyArray<{ estacion: EstacionReporteRoedores['estacion']; centro: Punto }>,
  k: number,
  leyenda: Leyenda,
): void {
  if (leyenda) {
    for (const { estacion, centro } of estaciones) marcadorGafer(doc, estacion, centro, k);
    return;
  }
  for (const { estacion, centro: c } of estaciones) {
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
function marcadorGafer(doc: Doc, estacion: EstacionReporteRoedores['estacion'], c: Punto, k: number): void {
  const radio = RADIO_MARCADOR * k;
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
  if (doc.y + alto > bajoMargen(doc)) doc.addPage();
  const y = doc.y;
  const columnas = aura ? 3 : 2;
  const ancho = (anchoUtil(doc) - 10 * (columnas - 1)) / columnas;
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
  if (doc.y + alto > bajoMargen(doc)) doc.addPage();
  const y = doc.y;
  const ancho = (anchoUtil(doc) - 10) / 2;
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
  doc.text('Sube o baja un nivel por visita. El color irradia y se intensifica entre estaciones cercanas.', xa + 8, y + 44, {
    width: ancho - 16,
  });
  doc.x = MARGEN;
  doc.y = y + alto + 10;
}

// ---------------------------------------------------------------------------
// Utilidades de texto y tablas
// ---------------------------------------------------------------------------

/** Celda de tabla: `color` es una muestra junto al texto; `fondo`, el relleno de la celda (tabla de calor). */
type Celda = string | { texto: string; color?: string; span?: number; fondo?: string; claro?: boolean };

interface Columna {
  titulo: string;
  ancho: number;
  /** Muestra de color junto al título (columnas del aura). */
  color?: string;
}

/** Salta de hoja si no caben `alto` puntos más. */
function asegurar(doc: Doc, alto: number): void {
  if (doc.y + alto > bajoMargen(doc)) doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
}

function titulo(doc: Doc, texto: string): void {
  // Room for the title plus a subtitle and its first line, so a heading is never left alone at the foot of a page.
  if (doc.y + 75 > bajoMargen(doc)) doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
  else doc.y += 10;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLOR_TEXTO).text(texto, MARGEN, doc.y, { width: anchoUtil(doc) });
  doc.moveDown(0.3);
}

/** Subtítulo; `espacio` es lo que debe caber debajo en la misma hoja (el gráfico que encabeza). */
function subtitulo(doc: Doc, texto: string, espacio = 30): void {
  if (doc.y + 14 + espacio > bajoMargen(doc)) doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
  else doc.y += 6;
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COLOR_TEXTO).text(texto, MARGEN, doc.y, { width: anchoUtil(doc) });
  doc.moveDown(0.2);
}

function nota(doc: Doc, texto: string): void {
  doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLOR_SUAVE).text(texto, MARGEN, doc.y, { width: anchoUtil(doc) });
}

function vinetas(doc: Doc, textos: readonly string[]): void {
  doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO);
  for (const t of textos) {
    asegurar(doc, 14);
    const y = doc.y;
    doc.text('•', MARGEN + 4, y, { width: 10, lineBreak: false });
    doc.text(t, MARGEN + 16, y, { width: ANCHO_UTIL - 16 });
    doc.moveDown(0.15);
  }
  doc.x = MARGEN;
}

/** Pares etiqueta / valor en dos columnas. */
function grilla(doc: Doc, filas: ReadonlyArray<[string, string]>): void {
  const anchoEtiqueta = ANCHO_UTIL * 0.3;
  for (const [etiqueta, valor] of filas) {
    doc.font('Helvetica').fontSize(9);
    const alto = Math.max(doc.heightOfString(valor, { width: ANCHO_UTIL - anchoEtiqueta - 6 }), 11) + 6;
    asegurar(doc, alto);
    const y = doc.y;
    doc.save().rect(MARGEN, y, anchoEtiqueta, alto).fill(COLOR_FONDO).restore();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLOR_TEXTO).text(etiqueta, MARGEN + 4, y + 3.5, { width: anchoEtiqueta - 8 });
    doc.font('Helvetica').fontSize(9).fillColor(COLOR_TEXTO).text(valor, MARGEN + anchoEtiqueta + 6, y + 3, { width: ANCHO_UTIL - anchoEtiqueta - 6 });
    doc.save().moveTo(MARGEN, y + alto).lineTo(MARGEN + ANCHO_UTIL, y + alto).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
}

function tabla(doc: Doc, columnas: Columna[], filas: Celda[][]): void {
  const anchos = columnas.map((c) => c.ancho * ANCHO_UTIL);
  const cabecera = () => {
    doc.font('Helvetica-Bold').fontSize(7.5);
    const alto = Math.max(...columnas.map((c, i) => doc.heightOfString(c.titulo, { width: anchos[i] - 6 }))) + 8;
    if (doc.y + alto + 14 > bajoMargen(doc)) doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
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
    if (doc.y + alto > bajoMargen(doc)) {
      doc.addPage({ size: 'A4', layout: 'portrait', margins: MARGENES });
      cabecera();
      doc.font('Helvetica').fontSize(8);
    }
    const y = doc.y;
    let x = MARGEN;
    celdas.forEach((c, i) => {
      if (c.fondo) doc.save().rect(x + 1, y + 1, anchosFila[i] - 2, alto - 2).fill(c.fondo).restore();
      if (c.color) doc.save().rect(x + 3, y + 4, 7, 7).fill(c.color).restore();
      doc.fillColor(c.claro ? PAPEL : COLOR_TEXTO).text(c.texto, x + (c.color ? 14 : 3), y + 3, { width: anchosFila[i] - (c.color ? 17 : 6) });
      x += anchosFila[i];
    });
    doc.save().moveTo(MARGEN, y + alto).lineTo(MARGEN + ANCHO_UTIL, y + alto).lineWidth(0.4).strokeColor(COLOR_LINEA).stroke().restore();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
}

/** Pie de cada hoja con la numeración "página X de Y", en el borde inferior de la hoja (A4 o A3, vertical u horizontal). */
function numerarPaginas(doc: Doc, codigo: string): void {
  const rango = doc.bufferedPageRange();
  for (let i = 0; i < rango.count; i++) {
    doc.switchToPage(rango.start + i);
    // Se baja el margen inferior a 0: escribir en el pie no debe disparar un salto de página.
    const margenInferior = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const ancho = anchoUtil(doc);
    const y = doc.page.height - 35;
    doc.font('Helvetica').fontSize(8).fillColor(COLOR_SUAVE);
    doc.text(codigo, MARGEN, y, { width: ancho / 2, align: 'left', lineBreak: false });
    doc.text(`Reporte de roedores · página ${i + 1} de ${rango.count}`, MARGEN + ancho / 2, y, {
      width: ancho / 2,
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

/** Número con hasta 2 decimales, sin ceros de más. */
function formatoNumero(valor: number): string {
  return String(Math.round(valor * 100) / 100);
}

function gramos(valor: number | undefined): string {
  return valor === undefined ? SIN_DATO : `${valor} g`;
}
