import { fechaCorta, fechasLegibles } from '../../../shared/lib/fecha';
import { useAlertas } from '../api/use-estadisticas';
import './solicitud-correccion-aviso.css';

export function SolicitudCorreccionAviso({ documentoId }: { documentoId: string }) {
  const { data, isError } = useAlertas();
  if (!data || isError) return null;

  const solicitud = data.alertas.find((a) =>
    a.categoria === 'CORRECCION_SOLICITADA' && a.entidad.tipo === 'DOCUMENTO' && a.entidad.documentoId === documentoId,
  );
  if (!solicitud) return null;

  return (
    <div className="solicitud-correccion-aviso" role="status">
      <p>{fechasLegibles(solicitud.mensaje)}</p>
      <time dateTime={solicitud.fecha}>{fechaCorta(solicitud.fecha, data.hoy)}</time>
    </div>
  );
}
