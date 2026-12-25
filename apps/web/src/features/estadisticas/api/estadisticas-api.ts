import type {
  AlertasResponse,
  CarpetaClienteResponse,
  ClientesSinServicioQuery,
  ClientesSinServicioResponse,
  ConsumoInsumosResponse,
  ControlActividadesQuery,
  ControlActividadesResponse,
  EstadisticasDrtQuery,
  EstadisticasDrtResponse,
  FiltroEstadisticasOperacion,
  HistorialServiciosQuery,
  HistorialServiciosResponse,
  ProyectoDetalle,
  ResumenClientesQuery,
  ResumenClientesResponse,
  ServiciosPorTipoResponse,
} from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';

/**
 * GAF-71 y spec §11: último servicio, próxima visita, vencimiento, cumplimiento y consumos recientes de cada cliente
 * activo; con tipo de servicio, solo de los servicios de ese tipo.
 */
export function obtenerResumenClientes(filtro: ResumenClientesQuery): Promise<ResumenClientesResponse> {
  return apiFetch<ResumenClientesResponse>('/estadisticas/clientes/resumen', {
    consulta: { desde: filtro.desde, hasta: filtro.hasta, tipoServicio: filtro.tipoServicio },
  });
}

/** GAF-71 y spec §11: visitas e inspecciones de cada técnico, por técnico, cliente, sede, tipo de servicio y período. */
export function obtenerControlActividades(filtro: ControlActividadesQuery): Promise<ControlActividadesResponse> {
  return apiFetch<ControlActividadesResponse>('/estadisticas/actividades', {
    consulta: {
      desde: filtro.desde,
      hasta: filtro.hasta,
      tecnicoId: filtro.tecnicoId,
      clienteId: filtro.clienteId,
      proyectoId: filtro.proyectoId,
      tipoServicio: filtro.tipoServicio,
    },
  });
}

/** Spec §10.1: clientes activos sin servicio en 90 días o más, con el tipo de servicio opcional. */
export function obtenerClientesSinServicio(filtro: ClientesSinServicioQuery): Promise<ClientesSinServicioResponse> {
  return apiFetch<ClientesSinServicioResponse>('/estadisticas/clientes/sin-servicio', { consulta: { tipoServicio: filtro.tipoServicio } });
}

/** Spec §1 y §3: una página del historial acumulativo de servicios del cliente. */
export function obtenerHistorialServicios(clienteId: string, consulta: HistorialServiciosQuery): Promise<HistorialServiciosResponse> {
  return apiFetch<HistorialServiciosResponse>(`/estadisticas/clientes/${clienteId}/historial`, {
    consulta: {
      orden: consulta.orden,
      limit: consulta.limit,
      offset: consulta.offset,
      proyectoId: consulta.proyectoId,
      tipoServicio: consulta.tipoServicio,
    },
  });
}

/** Spec §3: carpeta de PDF del cliente con la ruta CLIENTE / PROYECTO / SERVICIO / AÑO. */
export function obtenerCarpetaCliente(clienteId: string): Promise<CarpetaClienteResponse> {
  return apiFetch<CarpetaClienteResponse>(`/estadisticas/clientes/${clienteId}/carpeta`);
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
  return {
    desde: filtro.desde,
    hasta: filtro.hasta,
    clienteId: filtro.clienteId,
    proyectoId: filtro.proyectoId,
    tecnicoId: filtro.tecnicoId,
    tipoServicio: filtro.tipoServicio,
  };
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
