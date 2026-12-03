import { HISTORIAL_REPORTE_ROEDORES } from '@gafer/contracts';
import type { ImagenPlanoReporteRoedores, PlanoReporteRoedores, ReporteRoedores } from '@gafer/contracts';
import { estadoDelMapa, irradiacionDelMapa, resumenDelMapa, type VisitaMapa } from './mapa';
import { claveDeOrden } from './registro-visita';

/**
 * Reporte de Inspección de Roedores (GAF-63). Lógica pura: arma los datos del reporte con el MISMO cálculo que sirve
 * el mapa web de una visita (`estadoDelMapa`, `resumenDelMapa`, `irradiacionDelMapa`), para que el PDF coincida con
 * lo que se ve en pantalla.
 */

export interface PlanoParaReporte {
  id: string;
  nombre: string;
  puntos: PlanoReporteRoedores['puntos'];
  cerrado: boolean;
}

/** Visita del plano con registro de estaciones, en el orden en que la guarda el repositorio. */
export interface VisitaParaReporte extends VisitaMapa {
  hora: string;
}

/** Versión de la imagen del plano que aplica a la visita (GAF-101), con todas sus estaciones ubicadas. */
export type ImagenParaReporte = ImagenPlanoReporteRoedores;

/**
 * Mapa del plano al cierre de la visita, o `null` si el plano no tuvo estaciones registradas en ella. Con imagen, solo
 * se conservan las ubicaciones de las estaciones presentes en el reporte.
 */
export function planoDelReporte(
  plano: PlanoParaReporte,
  historial: readonly VisitaMapa[],
  visitaId: string,
  imagen: ImagenParaReporte | null = null,
): PlanoReporteRoedores | null {
  const indice = historial.findIndex((v) => v.id === visitaId);
  if (indice < 0) return null;
  const estaciones = estadoDelMapa(historial, indice).sort((a, b) => a.estacion.numero - b.estacion.numero);
  return {
    planoId: plano.id,
    nombre: plano.nombre,
    puntos: plano.puntos,
    cerrado: plano.cerrado,
    estaciones: estaciones.map((e) => ({
      estacion: e.estacion,
      posicion: e.posicion,
      historial: e.historial.slice(-HISTORIAL_REPORTE_ROEDORES),
    })),
    resumen: resumenDelMapa(estaciones, historial, indice),
    irradiacion: irradiacionDelMapa(estaciones).map(({ planoId: _plano, ...resto }) => resto),
    imagen: imagen ? imagenDelReporte(imagen, new Set(estaciones.map((e) => e.estacion.id))) : null,
  };
}

function imagenDelReporte(imagen: ImagenParaReporte, presentes: ReadonlySet<string>): ImagenPlanoReporteRoedores {
  return {
    version: imagen.version,
    storageKey: imagen.storageKey,
    contentType: imagen.contentType,
    vigenteDesde: imagen.vigenteDesde,
    ubicaciones: imagen.ubicaciones
      .filter((u) => presentes.has(u.estacionId))
      .map((u) => ({ estacionId: u.estacionId, posicion: { x: u.posicion.x, y: u.posicion.y } })),
  };
}

/** La visita más reciente (fecha, hora, id) con estaciones registradas en alguno de los planos, o `null`. */
export function ultimaVisitaConRegistro(historiales: ReadonlyArray<readonly VisitaParaReporte[]>): VisitaParaReporte | null {
  let ultima: VisitaParaReporte | null = null;
  for (const visita of historiales.flat()) {
    if (!ultima || claveDeOrden(visita.fecha, visita.hora, visita.id) > claveDeOrden(ultima.fecha, ultima.hora, ultima.id)) ultima = visita;
  }
  return ultima;
}

/**
 * Datos del reporte de un proyecto al cierre de una visita. Los planos sin registro en esa visita se nombran aparte.
 * Devuelve `null` si ningún plano tiene estaciones registradas en la visita.
 */
export function reporteRoedores(datos: {
  proyectoId: string;
  visita: { id: string; fecha: string };
  planos: ReadonlyArray<{ plano: PlanoParaReporte; historial: readonly VisitaMapa[]; imagen?: ImagenParaReporte | null }>;
}): ReporteRoedores | null {
  const conRegistro: PlanoReporteRoedores[] = [];
  const sinRegistro: string[] = [];
  for (const { plano, historial, imagen } of datos.planos) {
    const delReporte = planoDelReporte(plano, historial, datos.visita.id, imagen ?? null);
    if (delReporte) conRegistro.push(delReporte);
    else sinRegistro.push(plano.nombre);
  }
  if (conRegistro.length === 0) return null;
  const desde = conRegistro.map((p) => p.resumen.desde).sort()[0];
  return {
    version: 1,
    proyectoId: datos.proyectoId,
    visitaId: datos.visita.id,
    fechaVisita: datos.visita.fecha,
    periodo: { desde, hasta: datos.visita.fecha },
    planos: conRegistro,
    planosSinRegistro: sinRegistro,
  };
}
