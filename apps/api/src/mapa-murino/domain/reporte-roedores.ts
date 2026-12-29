import { HISTORIAL_REPORTE_ROEDORES } from '@gafer/contracts';
import type { ImagenPlanoReporteRoedores, PlanoAnteriorReporteRoedores, PlanoReporteRoedores, ReporteRoedores } from '@gafer/contracts';
import {
  actividadPorZona,
  consumoPorEstacion,
  estadoActualDeEstaciones,
  evolucionDelPrograma,
  historialDeConsumo,
  insumosDeLaVisita,
  tendenciaAura,
  type VisitaDelPrograma,
} from './estadisticas-reporte-roedores';
import { estadoDelMapa, irradiacionDelMapa, resumenDelMapa, type EstacionEnMapa, type VisitaMapa } from './mapa';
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

function ordenadas(estaciones: EstacionEnMapa[]): EstacionEnMapa[] {
  return estaciones.sort((a, b) => a.estacion.numero - b.estacion.numero);
}

/** Última visita registrada de un mes anterior, o la previa si todas son del mismo mes. */
export function indiceVisitaComparativa(historial: readonly VisitaMapa[], indice: number): number {
  if (indice < 1) return -1;
  const mesActual = historial[indice].fecha.slice(0, 7);
  for (let candidata = indice - 1; candidata >= 0; candidata--) {
    if (historial[candidata].fecha.slice(0, 7) < mesActual) return candidata;
  }
  return indice - 1;
}

/** Mapa comparativo (§10.2) al cierre de la visita elegida, con la imagen que aplicaba entonces. */
function planoAnterior(historial: readonly VisitaMapa[], indice: number, imagen: ImagenParaReporte | null): PlanoAnteriorReporteRoedores | null {
  if (indice < 0) return null;
  const estaciones = ordenadas(estadoDelMapa(historial, indice));
  return {
    visitaId: historial[indice].id,
    fecha: historial[indice].fecha,
    estaciones: estaciones.map((e) => ({ estacion: e.estacion, posicion: e.posicion })),
    irradiacion: irradiacionDelMapa(estaciones).map(({ planoId: _plano, ...resto }) => resto),
    imagen: imagen ? imagenDelReporte(imagen, new Set(estaciones.map((e) => e.estacion.id))) : null,
  };
}

/**
 * Mapa del plano al cierre de la visita, o `null` si el plano no tuvo estaciones registradas en ella. Con imagen, solo
 * se conservan las ubicaciones de las estaciones presentes en el reporte. Lleva además la tendencia del aura de cada
 * estación y el plano de la visita comparativa (con `imagenAnterior`, la imagen que aplicaba entonces).
 */
export function planoDelReporte(
  plano: PlanoParaReporte,
  historial: readonly VisitaMapa[],
  visitaId: string,
  imagen: ImagenParaReporte | null = null,
  imagenAnterior: ImagenParaReporte | null = null,
): PlanoReporteRoedores | null {
  const indice = historial.findIndex((v) => v.id === visitaId);
  if (indice < 0) return null;
  const estaciones = ordenadas(estadoDelMapa(historial, indice));
  const indiceComparativo = indiceVisitaComparativa(historial, indice);
  const anterior = planoAnterior(historial, indiceComparativo, imagenAnterior);
  const estacionesPrevias = indiceComparativo === indice - 1 ? anterior?.estaciones : estadoDelMapa(historial, indice - 1);
  const auraAnterior = new Map(estacionesPrevias?.map((e) => [e.estacion.id, e.estacion.colorAura]));
  return {
    planoId: plano.id,
    nombre: plano.nombre,
    puntos: plano.puntos,
    cerrado: plano.cerrado,
    estaciones: estaciones.map((e) => ({
      estacion: e.estacion,
      posicion: e.posicion,
      historial: e.historial.slice(-HISTORIAL_REPORTE_ROEDORES),
      tendencia: tendenciaAura(auraAnterior.get(e.estacion.id), e.estacion.colorAura),
    })),
    resumen: resumenDelMapa(estaciones, historial, indice),
    irradiacion: irradiacionDelMapa(estaciones).map(({ planoId: _plano, ...resto }) => resto),
    imagen: imagen ? imagenDelReporte(imagen, new Set(estaciones.map((e) => e.estacion.id))) : null,
    anterior,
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
 *
 * Incluye las estadísticas para el cliente (§10.2) calculadas con el mismo historial; el cumplimiento del programa
 * (visitas realizadas vs. programadas) depende del contrato, no del mapa, y queda `null` para que lo agregue quien lo
 * conoce.
 */
export function reporteRoedores(datos: {
  proyectoId: string;
  visita: { id: string; fecha: string };
  planos: ReadonlyArray<{
    plano: PlanoParaReporte;
    historial: readonly VisitaDelPrograma[];
    imagen?: ImagenParaReporte | null;
    /** Imagen que aplicaba en la visita elegida para el mapa comparativo. */
    imagenAnterior?: ImagenParaReporte | null;
  }>;
}): ReporteRoedores | null {
  const conRegistro: PlanoReporteRoedores[] = [];
  const sinRegistro: string[] = [];
  const estacionesDeLaVisita: EstacionEnMapa[][] = [];
  const historiales: ReturnType<typeof historialDeConsumo>[] = [];
  for (const { plano, historial, imagen, imagenAnterior } of datos.planos) {
    const delReporte = planoDelReporte(plano, historial, datos.visita.id, imagen ?? null, imagenAnterior ?? null);
    if (!delReporte) {
      sinRegistro.push(plano.nombre);
      continue;
    }
    const indice = historial.findIndex((v) => v.id === datos.visita.id);
    conRegistro.push(delReporte);
    estacionesDeLaVisita.push(estadoDelMapa(historial, indice));
    historiales.push(historialDeConsumo(plano, historial, indice));
  }
  if (conRegistro.length === 0) return null;
  const desde = conRegistro.map((p) => p.resumen.desde).sort()[0];
  const porEstacion = consumoPorEstacion(conRegistro);
  return {
    version: 1,
    proyectoId: datos.proyectoId,
    visitaId: datos.visita.id,
    fechaVisita: datos.visita.fecha,
    periodo: { desde, hasta: datos.visita.fecha },
    planos: conRegistro,
    planosSinRegistro: sinRegistro,
    estadisticas: {
      ...evolucionDelPrograma(
        datos.planos.map((p) => p.historial),
        datos.visita.id,
      ),
      historialConsumo: historiales,
      porZona: actividadPorZona(conRegistro),
      ...(porEstacion ? { consumoPorEstacion: porEstacion } : {}),
      estadoActual: estadoActualDeEstaciones(conRegistro),
      insumos: insumosDeLaVisita(estacionesDeLaVisita, datos.visita.fecha),
      cumplimiento: null,
    },
  };
}
