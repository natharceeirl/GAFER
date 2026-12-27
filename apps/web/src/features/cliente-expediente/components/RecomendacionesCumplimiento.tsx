import { useId } from 'react';
import { mensajeDeError } from '../../../shared/api/errores';
import { fechaCorta } from '../../../shared/lib/fecha';
import { toast } from '../../../shared/lib/toast';
import { Badge } from '../../../shared/ui/atoms/Badge';
import { Button } from '../../../shared/ui/atoms/Button';
import type { RecomendacionCliente } from '../api/recomendaciones-api';
import { useActualizarCumplimientoRecomendacion, useRecomendacionesCliente } from '../api/use-recomendaciones';

export function RecomendacionesCumplimiento({ clienteId, hoy }: { clienteId: string; hoy: string }) {
  const tituloId = useId();
  const { data } = useRecomendacionesCliente(clienteId);
  const { mutateAsync, isPending } = useActualizarCumplimientoRecomendacion();
  const items = data?.items;
  if (!items?.length) return null;

  const cumplidas = items.filter((item) => item.cumplida).length;

  async function cambiarCumplimiento({ texto, cumplida }: RecomendacionCliente) {
    try {
      await mutateAsync({ clienteId, cambio: { texto, cumplida: !cumplida } });
      toast.exito(cumplida ? 'Recomendación reabierta.' : 'Recomendación marcada como cumplida.');
    } catch (error) {
      toast.error(mensajeDeError(error));
    }
  }

  return (
    <section className="expediente-ficha" aria-labelledby={tituloId}>
      <h2 id={tituloId} className="expediente-ficha__titulo">Recomendaciones y cumplimiento</h2>
      <div className="expediente-recomendaciones__resumen" aria-live="polite" aria-atomic="true">
        <span>Pendientes <strong>{items.length - cumplidas}</strong></span>
        <span>Cumplidas <strong>{cumplidas}</strong></span>
      </div>
      <ul className="expediente-recomendaciones__lista">
        {items.map((item, indice) => {
          const textoId = `${tituloId}-recomendacion-${indice}`;
          return (
            <li key={item.texto} className="expediente-recomendacion">
              <div className="expediente-recomendacion__detalle">
                <div className="expediente-recomendacion__estado">
                  <strong id={textoId}>{item.texto}</strong>
                  <Badge color={item.cumplida ? 'VERDE' : 'AMARILLO'}>{item.cumplida ? 'Cumplida' : 'Pendiente'}</Badge>
                </div>
                <p className="expediente-recomendacion__meta">
                  {item.veces} {item.veces === 1 ? 'mención' : 'menciones'} · Última mención{' '}
                  <time dateTime={item.ultimaFecha}>{fechaCorta(item.ultimaFecha, hoy)}</time>
                </p>
                {item.cumplida && (item.fechaCumplimiento || item.marcadoPor) ? (
                  <p className="expediente-recomendacion__meta">
                    {item.fechaCumplimiento ? (
                      <>Fecha de cumplimiento <time dateTime={item.fechaCumplimiento}>{fechaCorta(item.fechaCumplimiento, hoy)}</time></>
                    ) : null}
                    {item.fechaCumplimiento && item.marcadoPor ? ' · ' : null}
                    {item.marcadoPor ? `Marcada por ${item.marcadoPor}` : null}
                  </p>
                ) : null}
              </div>
              <Button
                type="button"
                variant="secondary"
                aria-describedby={textoId}
                disabled={isPending}
                onClick={() => void cambiarCumplimiento(item)}
              >
                {item.cumplida ? 'Reabrir' : 'Marcar como cumplida'}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
