import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ControlActividadesQuery, ResumenClientesQuery } from '@gafer/contracts';
import { obtenerControlActividades, obtenerResumenClientes } from './estadisticas-api';
import { periodoValido } from '../model/periodo';

export const estadisticasKeys = {
  resumenClientes: (periodo: ResumenClientesQuery) => ['estadisticas', 'clientes', periodo.desde, periodo.hasta] as const,
  actividades: (filtro: ControlActividadesQuery) => ['estadisticas', 'actividades', filtro.desde, filtro.hasta, filtro.tecnicoId ?? ''] as const,
};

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
