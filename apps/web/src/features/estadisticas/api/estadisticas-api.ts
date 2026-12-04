import type {
  AlertasResponse,
  ConsumoInsumosResponse,
  ControlActividadesQuery,
  ControlActividadesResponse,
  EstadisticasDrtQuery,
  EstadisticasDrtResponse,
  FiltroEstadisticasOperacion,
  ProyectoDetalle,
  ResumenClientesQuery,
  ResumenClientesResponse,
  ServiciosPorTipoResponse,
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

/** GAF-106: gráficos DRT del período, con los filtros opcionales de cliente, sede y área. */
export function obtenerEstadisticasDrt(filtro: EstadisticasDrtQuery): Promise<EstadisticasDrtResponse> {
  return apiFetch<EstadisticasDrtResponse>('/estadisticas/drt', {
    consulta: { desde: filtro.desde, hasta: filtro.hasta, clienteId: filtro.clienteId, proyectoId: filtro.proyectoId, area: filtro.area },
  });
}

/** GAF-106: sedes de un cliente para el filtro (solo la lista; sin sus servicios). */
export function listarSedesDeCliente(clienteId: string): Promise<Array<Pick<ProyectoDetalle, 'id' | 'nombre'>>> {
  return apiFetch<ProyectoDetalle[]>(`/mantenimiento/proyectos/cliente/${clienteId}`);
}

function consultaOperacion(filtro: FiltroEstadisticasOperacion) {
  return { desde: filtro.desde, hasta: filtro.hasta, clienteId: filtro.clienteId, proyectoId: filtro.proyectoId, tecnicoId: filtro.tecnicoId };
}

/** Inspecciones ejecutadas por tipo de servicio y mes, con los filtros opcionales de cliente, sede y técnico. */
export function obtenerServiciosPorTipo(filtro: FiltroEstadisticasOperacion): Promise<ServiciosPorTipoResponse> {
  return apiFetch<ServiciosPorTipoResponse>('/estadisticas/servicios-por-tipo', { consulta: consultaOperacion(filtro) });
}

/** Consumo mensual de cada insumo en su unidad, de los insumos congelados al cerrar cada inspección. */
export function obtenerConsumoInsumos(filtro: FiltroEstadisticasOperacion): Promise<ConsumoInsumosResponse> {
  return apiFetch<ConsumoInsumosResponse>('/estadisticas/consumo-insumos', { consulta: consultaOperacion(filtro) });
}

/** GAF-74: alertas activas del panel, calculadas por el servidor en cada consulta. */
export function obtenerAlertas(): Promise<AlertasResponse> {
  return apiFetch<AlertasResponse>('/estadisticas/alertas');
}
