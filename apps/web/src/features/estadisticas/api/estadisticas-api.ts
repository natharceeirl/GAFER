import type {
  AlertasResponse,
  ControlActividadesQuery,
  ControlActividadesResponse,
  ResumenClientesQuery,
  ResumenClientesResponse,
} from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';

/** GAF-71: último servicio, próxima visita, vencimiento y cumplimiento de cada cliente activo. */
export function obtenerResumenClientes(periodo: ResumenClientesQuery): Promise<ResumenClientesResponse> {
  return apiFetch<ResumenClientesResponse>('/estadisticas/clientes/resumen', { consulta: { desde: periodo.desde, hasta: periodo.hasta } });
}

/** GAF-71: visitas e inspecciones de cada técnico en el período. */
export function obtenerControlActividades(filtro: ControlActividadesQuery): Promise<ControlActividadesResponse> {
  return apiFetch<ControlActividadesResponse>('/estadisticas/actividades', {
    consulta: { desde: filtro.desde, hasta: filtro.hasta, tecnicoId: filtro.tecnicoId },
  });
}

/** GAF-74: alertas activas del panel, calculadas por el servidor en cada consulta. */
export function obtenerAlertas(): Promise<AlertasResponse> {
  return apiFetch<AlertasResponse>('/estadisticas/alertas');
}
