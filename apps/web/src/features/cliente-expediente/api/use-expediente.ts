import { useQuery } from '@tanstack/react-query';
import { listarDocumentos } from '../../documentos/api/documentos-api';
import { documentosKeys } from '../../documentos/api/use-documentos';
import { obtenerAlertas } from '../../estadisticas/api/estadisticas-api';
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

/** Visitas del cliente en el período (`GET /operaciones/visitas?clienteId=`): historial de servicios por sede. */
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
