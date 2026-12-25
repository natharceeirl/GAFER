import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import type {
  ClientesSinServicioQuery,
  ControlActividadesQuery,
  EstadisticasDrtQuery,
  FiltroEstadisticasOperacion,
  ResumenClientesQuery,
  TipoServicio,
} from '@gafer/contracts';
import {
  listarSedesDeCliente,
  obtenerAlertas,
  obtenerClientesSinServicio,
  obtenerConsumoInsumos,
  obtenerControlActividades,
  obtenerServiciosPorTipo,
  obtenerEstadisticasDrt,
  obtenerResumenClientes,
} from './estadisticas-api';
import { periodoValido } from '../model/periodo';
import type { PeriodoMensual } from '../model/estadisticas';

export const estadisticasKeys = {
  resumenClientes: (filtro: ResumenClientesQuery) => ['estadisticas', 'clientes', filtro.desde, filtro.hasta, filtro.tipoServicio ?? ''] as const,
  actividades: (filtro: ControlActividadesQuery) =>
    [
      'estadisticas',
      'actividades',
      filtro.desde,
      filtro.hasta,
      filtro.tecnicoId ?? '',
      filtro.clienteId ?? '',
      filtro.proyectoId ?? '',
      filtro.tipoServicio ?? '',
    ] as const,
  sinServicio: (filtro: ClientesSinServicioQuery) => ['estadisticas', 'sin-servicio', filtro.tipoServicio ?? ''] as const,
  alertas: ['estadisticas', 'alertas'] as const,
  drt: (filtro: EstadisticasDrtQuery) =>
    ['estadisticas', 'drt', filtro.desde, filtro.hasta, filtro.clienteId ?? '', filtro.proyectoId ?? '', filtro.area ?? ''] as const,
  sedes: (clienteId: string) => ['estadisticas', 'sedes', clienteId] as const,
  serviciosPorTipo: (filtro: FiltroEstadisticasOperacion) => ['estadisticas', 'servicios-por-tipo', ...claveOperacion(filtro)] as const,
  consumoInsumos: (filtro: FiltroEstadisticasOperacion) => ['estadisticas', 'consumo-insumos', ...claveOperacion(filtro)] as const,
};

function claveOperacion(filtro: FiltroEstadisticasOperacion) {
  return [filtro.desde, filtro.hasta, filtro.clienteId ?? '', filtro.proyectoId ?? '', filtro.tecnicoId ?? '', filtro.tipoServicio ?? ''] as const;
}

/** Inspecciones ejecutadas por tipo de servicio y mes; un período inválido no se consulta. */
export function useServiciosPorTipo(filtro: FiltroEstadisticasOperacion) {
  return useQuery({
    queryKey: estadisticasKeys.serviciosPorTipo(filtro),
    queryFn: () => obtenerServiciosPorTipo(filtro),
    enabled: periodoValido(filtro),
    placeholderData: keepPreviousData,
  });
}

/** Consumo mensual de insumos; un período inválido no se consulta. */
export function useConsumoInsumos(filtro: FiltroEstadisticasOperacion) {
  return useQuery({
    queryKey: estadisticasKeys.consumoInsumos(filtro),
    queryFn: () => obtenerConsumoInsumos(filtro),
    enabled: periodoValido(filtro),
    placeholderData: keepPreviousData,
  });
}

export function useResumenClientes(periodo: ResumenClientesQuery) {
  return useQuery({
    queryKey: estadisticasKeys.resumenClientes(periodo),
    queryFn: () => obtenerResumenClientes(periodo),
    enabled: periodoValido(periodo),
    placeholderData: keepPreviousData,
  });
}

export function useControlActividades(filtro: ControlActividadesQuery) {
  return useQuery({
    queryKey: estadisticasKeys.actividades(filtro),
    queryFn: () => obtenerControlActividades(filtro),
    enabled: periodoValido(filtro),
    placeholderData: keepPreviousData,
  });
}

/** Spec §10.1: clientes sin servicio en 90+ días, por tipo de servicio. */
export function useClientesSinServicio(filtro: ClientesSinServicioQuery) {
  return useQuery({ queryKey: estadisticasKeys.sinServicio(filtro), queryFn: () => obtenerClientesSinServicio(filtro), placeholderData: keepPreviousData });
}

/** Filtros del gráfico de ejecutados vs. programados (spec §10.1): técnico, cliente y tipo de servicio. */
export interface FiltroActividadesMensuales {
  tecnicoId?: string;
  clienteId?: string;
  tipoServicio?: TipoServicio;
}

/**
 * GAF-69: control de actividades de cada mes, para el gráfico de ejecutados vs. programados. El API no agrupa por mes:
 * se consulta un período por mes (de 3 a 12 consultas, cada una en su propia caché).
 */
export function useActividadesMensuales(periodos: readonly PeriodoMensual[], segmento: FiltroActividadesMensuales = {}) {
  return useQueries({
    queries: periodos.map((p) => {
      const filtro = { desde: p.desde, hasta: p.hasta, ...segmento };
      return { queryKey: estadisticasKeys.actividades(filtro), queryFn: () => obtenerControlActividades(filtro) };
    }),
    combine: (resultados) => ({
      datos: resultados.map((r) => r.data),
      isPending: resultados.some((r) => r.isPending),
      isError: resultados.some((r) => r.isError),
      reintentar: () => resultados.filter((r) => r.isError).forEach((r) => void r.refetch()),
    }),
  });
}

/** GAF-106: gráficos DRT; un período inválido no se consulta. */
export function useEstadisticasDrt(filtro: EstadisticasDrtQuery) {
  return useQuery({
    queryKey: estadisticasKeys.drt(filtro),
    queryFn: () => obtenerEstadisticasDrt(filtro),
    enabled: periodoValido(filtro),
    placeholderData: keepPreviousData,
  });
}

/** GAF-106: sedes del cliente elegido en el filtro DRT; sin cliente no consulta. */
export function useSedesDeCliente(clienteId: string) {
  return useQuery({
    queryKey: estadisticasKeys.sedes(clienteId),
    queryFn: () => listarSedesDeCliente(clienteId),
    enabled: clienteId !== '',
  });
}

/** GAF-74: alertas activas; la comparten la pestaña "Hoy" y las estadísticas. */
export function useAlertas() {
  return useQuery({ queryKey: estadisticasKeys.alertas, queryFn: obtenerAlertas });
}
