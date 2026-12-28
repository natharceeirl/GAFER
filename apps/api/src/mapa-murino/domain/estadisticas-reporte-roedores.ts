import { COLUMNAS_HISTORIAL_CONSUMO, EstadoVisitaEstacionSchema } from '@gafer/contracts';
import type {
  CeldaHistorialConsumo,
  ColorAura,
  EstadisticasReporteRoedores,
  HistorialConsumoPlano,
  InspeccionRegistrada,
  PlanoReporteRoedores,
  TendenciaAura,
} from '@gafer/contracts';
import { estadoDelMapa, NIVELES_AURA, type EstacionEnMapa, type VisitaMapa } from './mapa';
import { claveDeOrden } from './registro-visita';

/**
 * Estadísticas para el cliente del Reporte de Inspección de Roedores (spec §6.2 y §10.2). Lógica pura: todo sale de lo
 * registrado en campo en el mapa murino (sin ingreso adicional de datos) con el mismo cálculo que el mapa web
 * (`estadoDelMapa`). Se calculan al crear el reporte y se congelan con él, así que el PDF que se emite al aprobarlo
 * muestra exactamente lo que se revisó.
 */

/** Tendencia del aura (§6.2): compara su nivel con el de la visita anterior; sin visita anterior parte de "sin aura". */
export function tendenciaAura(anterior: ColorAura | undefined, actual: ColorAura): TendenciaAura {
  const diferencia = NIVELES_AURA.indexOf(actual) - NIVELES_AURA.indexOf(anterior ?? 'SIN_COLOR');
  return diferencia > 0 ? 'SUBE' : diferencia < 0 ? 'BAJA' : 'IGUAL';
}

/** Inspección registrada en la visita del día `fecha` (la última del historial), si la estación se inspeccionó. */
function inspeccionDelDia(estacion: EstacionEnMapa, fecha: string): InspeccionRegistrada | undefined {
  const ultima = estacion.historial.at(-1);
  return ultima?.fecha === fecha ? ultima : undefined;
}

/** Lo que se vio de la estación al cierre de la visita del día `fecha`, como celda de la tabla de calor. */
function celdaDe(estacion: EstacionEnMapa, fecha: string): CeldaHistorialConsumo {
  if (estacion.instaladaEnVisita) return { estado: 'INSTALADA' };
  const inspeccion = inspeccionDelDia(estacion, fecha);
  const porcentaje = inspeccion?.porcentajeConsumo !== undefined ? { porcentaje: inspeccion.porcentajeConsumo } : {};
  switch (estacion.estacion.estadoVisita) {
    case 'SIN_INSPECCION':
      return { estado: 'SIN_INSPECCION' };
    case 'CON_ACTIVIDAD':
      return { estado: 'CON_CONSUMO', ...porcentaje };
    default:
      return { estado: 'SIN_CONSUMO', ...porcentaje };
  }
}

/**
 * Tabla de calor (§10.2): las estaciones presentes al cierre de la visita `indice` en filas y las últimas `columnas`
 * visitas del plano hasta esa en columnas. Una celda `null` es una visita en que la estación aún no existía.
 */
export function historialDeConsumo(
  plano: { id: string; nombre: string },
  historial: readonly VisitaMapa[],
  indice: number,
  columnas = COLUMNAS_HISTORIAL_CONSUMO,
): HistorialConsumoPlano {
  const desde = Math.max(0, indice - columnas + 1);
  const visitas = historial.slice(desde, indice + 1);
  const estados = visitas.map((_, i) => new Map(estadoDelMapa(historial, desde + i).map((e) => [e.estacion.id, e])));
  const presentes = [...estados[estados.length - 1].values()].sort((a, b) => a.estacion.numero - b.estacion.numero);
  return {
    planoId: plano.id,
    nombre: plano.nombre,
    visitas: visitas.map((v) => ({ visitaId: v.id, fecha: v.fecha })),
    filas: presentes.map((p) => ({
      estacionId: p.estacion.id,
      numero: p.estacion.numero,
      celdas: estados.map((estado, i) => {
        const e = estado.get(p.estacion.id);
        return e ? celdaDe(e, visitas[i].fecha) : null;
      }),
    })),
  };
}

/** Visita del historial de un plano; `hora` (si se conoce) ordena las visitas del mismo día. */
export type VisitaDelPrograma = VisitaMapa & { hora?: string };

/**
 * Evolución de actividad por visita (§10.2): cada visita del programa (del proyecto, con estaciones registradas en
 * algún plano) hasta la del reporte, en orden, con las estaciones presentes y las con consumo (ícono rojo) al cierre,
 * sumando los planos registrados en ella. `visitaAcumulada` es el número de la visita del reporte en el programa.
 */
export function evolucionDelPrograma(
  historiales: ReadonlyArray<readonly VisitaDelPrograma[]>,
  visitaId: string,
): Pick<EstadisticasReporteRoedores, 'visitaAcumulada' | 'evolucion'> {
  const porVisita = new Map<string, { visitaId: string; fecha: string; clave: string; estaciones: number; conConsumo: number }>();
  for (const historial of historiales) {
    historial.forEach((visita, indice) => {
      const estaciones = estadoDelMapa(historial, indice);
      const fila = porVisita.get(visita.id) ?? {
        visitaId: visita.id,
        fecha: visita.fecha,
        clave: claveDeOrden(visita.fecha, visita.hora ?? '', visita.id),
        estaciones: 0,
        conConsumo: 0,
      };
      fila.estaciones += estaciones.length;
      fila.conConsumo += estaciones.filter((e) => e.estacion.colorIcono === 'ROJO').length;
      porVisita.set(visita.id, fila);
    });
  }
  const ordenadas = [...porVisita.values()].sort((a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0));
  const hasta = ordenadas.findIndex((v) => v.visitaId === visitaId);
  const evolucion = ordenadas.slice(0, hasta + 1).map(({ clave: _clave, ...fila }) => fila);
  return { visitaAcumulada: Math.max(1, evolucion.length), evolucion };
}

/**
 * Insumos utilizados en la visita (§6.2 sección 3): el cebo de las estaciones inspeccionadas ese día agrupado por tipo
 * (rodenticida), lote y vencimiento, con cuántas estaciones lo tienen y la cantidad total repuesta (reposición tras el
 * consumo o cebo repuesto sin consumo), en gramos. La visita de instalación no registra cebo en el mapa.
 */
export function insumosDeLaVisita(
  estacionesPorPlano: ReadonlyArray<readonly EstacionEnMapa[]>,
  fecha: string,
): EstadisticasReporteRoedores['insumos'] {
  const grupos = new Map<string, EstadisticasReporteRoedores['insumos'][number]>();
  for (const estacion of estacionesPorPlano.flat()) {
    const inspeccion = inspeccionDelDia(estacion, fecha);
    if (!inspeccion?.tipoCebo) continue;
    const clave = JSON.stringify([inspeccion.tipoCebo, inspeccion.lote ?? null, inspeccion.vencimiento ?? null]);
    const grupo = grupos.get(clave) ?? {
      rodenticida: inspeccion.tipoCebo,
      lote: inspeccion.lote ?? null,
      vencimiento: inspeccion.vencimiento ?? null,
      estaciones: 0,
      cantidadRepuestaGramos: 0,
    };
    grupo.estaciones += 1;
    grupo.cantidadRepuestaGramos += inspeccion.cantidadReposicion ?? inspeccion.cantidadRepuesta ?? 0;
    grupos.set(clave, grupo);
  }
  return [...grupos.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, grupo]) => grupo);
}

const MAX_ESTACIONES_INDIVIDUALES = 6;

/**
 * Consumo de la visita por estación (§10.2 torta) cuando el local tiene un solo plano: por zona sería una única porción.
 * Las estaciones de mayor consumo van una a una y el resto, junto. `undefined` con varios planos.
 */
export function consumoPorEstacion(planos: readonly PlanoReporteRoedores[]): EstadisticasReporteRoedores['consumoPorEstacion'] {
  if (planos.length !== 1) return undefined;
  const conConsumo = planos[0].estaciones
    .filter((e) => e.estacion.colorIcono === 'ROJO')
    .map(({ estacion, historial }) => {
      const porcentajeConsumo = historial.at(-1)?.porcentajeConsumo || null;
      // Las inspecciones que registran actividad sin cuantificarla conservan una porción mínima.
      return { numero: estacion.numero as number | null, estaciones: 1, peso: porcentajeConsumo ?? 1, porcentajeConsumo };
    })
    .sort((a, b) => b.peso - a.peso || a.numero! - b.numero!);
  const otras = conConsumo.slice(MAX_ESTACIONES_INDIVIDUALES);
  return [
    ...conConsumo.slice(0, MAX_ESTACIONES_INDIVIDUALES),
    ...(otras.length > 0
      ? [{ numero: null, estaciones: otras.length, peso: otras.reduce((total, { peso }) => total + peso, 0), porcentajeConsumo: null }]
      : []),
  ];
}

/** Actividad de la visita por zona, que es el plano (§10.2 torta): estaciones y estaciones con consumo. */
export function actividadPorZona(planos: readonly PlanoReporteRoedores[]): EstadisticasReporteRoedores['porZona'] {
  return planos.map((p) => ({
    zona: p.nombre,
    estaciones: p.estaciones.length,
    conConsumo: p.estaciones.filter((e) => e.estacion.colorIcono === 'ROJO').length,
  }));
}

/** Estado actual de todas las estaciones (§10.2 barras): por estado en la visita, color del ícono y color del aura. */
export function estadoActualDeEstaciones(planos: readonly PlanoReporteRoedores[]): EstadisticasReporteRoedores['estadoActual'] {
  const estaciones = planos.flatMap((p) => p.estaciones.map((e) => e.estacion));
  const contar = <K extends string>(claves: readonly K[], de: (e: (typeof estaciones)[number]) => K) =>
    Object.fromEntries(claves.map((k) => [k, estaciones.filter((e) => de(e) === k).length])) as Record<K, number>;
  return {
    porEstado: contar(EstadoVisitaEstacionSchema.options, (e) => e.estadoVisita ?? (e.colorIcono === 'ROJO' ? 'CON_ACTIVIDAD' : 'SIN_ACTIVIDAD')),
    icono: contar(['VERDE', 'ROJO'] as const, (e) => e.colorIcono),
    aura: contar(NIVELES_AURA, (e) => e.colorAura),
  };
}
