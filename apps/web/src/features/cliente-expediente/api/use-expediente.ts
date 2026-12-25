import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { HistorialServiciosQuery } from '@gafer/contracts';
import { listarDocumentos } from '../../documentos/api/documentos-api';
import { documentosKeys } from '../../documentos/api/use-documentos';
import { obtenerAlertas, obtenerCarpetaCliente, obtenerHistorialServicios } from '../../estadisticas/api/estadisticas-api';
import { estadisticasKeys } from '../../estadisticas/api/use-estadisticas';
import { listarVisitas } from '../../programacion/api/programacion-api';
import { programacionKeys } from '../../programacion/api/use-programacion';

/**
 * Datos reales del expediente del cliente. Cada consulta reutiliza la clave de caché de su pantalla de origen, de modo
 * que aprobar un documento o reprogramar una visita también refresca el expediente.
 */

/** Documentos del cliente (`GET /documentos?clienteId=`): numeración correlativa y carpeta de PDF. */
export function useDocumentosDelCliente(clienteId: string | null) {
  const filtros = { clienteId: clienteId ?? '' };
  return useQuery({ queryKey: documentosKeys.lista(filtros), queryFn: () => listarDocumentos(filtros), enabled: clienteId !== null });
}

/** Visitas del cliente en el período (`GET /operaciones/visitas?clienteId=`): la vista del técnico (C10). */
export function useVisitasDelCliente(clienteId: string | null, periodo: { desde: string; hasta: string }) {
  return useQuery({
    queryKey: programacionKeys.delCliente(clienteId ?? '', periodo.desde, periodo.hasta),
    queryFn: () => listarVisitas({ ...periodo, clienteId: clienteId as string }),
    enabled: clienteId !== null,
  });
}

/** Alertas del panel (`GET /estadisticas/alertas`): de ellas salen las estaciones en rojo del cliente. */
export function useAlertasDelExpediente(activa: boolean) {
  return useQuery({ queryKey: estadisticasKeys.alertas, queryFn: obtenerAlertas, enabled: activa });
}

export const expedienteKeys = {
  historial: (clienteId: string, consulta: HistorialServiciosQuery) =>
    ['expediente', clienteId, 'historial', consulta.orden, consulta.limit, consulta.offset, consulta.proyectoId ?? '', consulta.tipoServicio ?? ''] as const,
  carpeta: (clienteId: string) => ['expediente', clienteId, 'carpeta'] as const,
};

/** Historial acumulativo de servicios (spec §1 y §3): una página, en el orden pedido; la anterior queda a la vista. */
export function useHistorialServicios(clienteId: string, consulta: HistorialServiciosQuery) {
  return useQuery({
    queryKey: expedienteKeys.historial(clienteId, consulta),
    queryFn: () => obtenerHistorialServicios(clienteId, consulta),
    placeholderData: keepPreviousData,
  });
}

/** Carpeta de PDF del cliente con la ruta CLIENTE / PROYECTO / SERVICIO / AÑO (spec §3). */
export function useCarpetaCliente(clienteId: string | null) {
  return useQuery({
    queryKey: expedienteKeys.carpeta(clienteId ?? ''),
    queryFn: () => obtenerCarpetaCliente(clienteId as string),
    enabled: clienteId !== null,
  });
}
