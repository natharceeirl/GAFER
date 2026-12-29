import { useEffect } from 'react';
import type { EventoAuditoriaListado } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { diferenciasDeEvento, textoDeValor, type TipoCambio } from '../model/diferencias';
import { fechaHoraCorta } from '../../../shared/lib/fecha';
import { describirAccion, identidadEntidad, NOMBRE_MODULO, NOMBRE_ROL_AUDITORIA, nombreCampo, nombreDe, nombreEntidad } from '../model/etiquetas';

const NOMBRE_CAMBIO: Record<TipoCambio, string> = {
  agregado: 'Agregado',
  quitado: 'Quitado',
  modificado: 'Modificado',
  igual: 'Sin cambio',
};

interface Props {
  evento: EventoAuditoriaListado;
  onCerrar: () => void;
}

/** Panel lateral de solo lectura con el evento completo y la comparación del valor anterior con el nuevo (GAF-75). */
export function DetalleEventoDrawer({ evento, onCerrar }: Props) {
  const filas = diferenciasDeEvento(evento.payloadAnterior, evento.payloadNuevo);
  const detalles = Object.entries(evento.detalles);

  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, [onCerrar]);

  return (
    <div className="aud-drawer__fondo" onClick={onCerrar}>
      <aside
        className="aud-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Detalle del evento"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="aud-drawer__cabecera">
          <h2>{describirAccion(evento)}</h2>
          <Button type="button" variant="secondary" onClick={onCerrar}>
            Cerrar
          </Button>
        </header>

        <dl className="aud-drawer__datos">
          <dt>Fecha (Lima)</dt>
          <dd>
            <time dateTime={evento.createdAt}>{fechaHoraCorta(evento.createdAt)}</time>
          </dd>
          <dt>Usuario</dt>
          <dd className="aud-mono">{evento.actorUsuario}</dd>
          <dt>Rol</dt>
          <dd>{nombreDe(NOMBRE_ROL_AUDITORIA, evento.actorRol)}</dd>
          <dt>Módulo</dt>
          <dd>{nombreDe(NOMBRE_MODULO, evento.modulo)}</dd>
          <dt>Entidad</dt>
          <dd>{[nombreEntidad(evento.entidad), identidadEntidad(evento)].filter(Boolean).join(' · ')}</dd>
          <dt>Código de la acción</dt>
          <dd className="aud-mono">{evento.accion}</dd>
          <dt>ID de la entidad</dt>
          <dd className="aud-mono">
            {evento.entidad} · {evento.entidadId}
          </dd>
          <dt>ID del evento</dt>
          <dd className="aud-mono">{evento.id}</dd>
        </dl>

        <h3>Valor anterior y nuevo</h3>
        {filas.length === 0 ? (
          <p className="aud-vacio">El evento no registra valores.</p>
        ) : (
          <table className="aud-diff">
            <thead>
              <tr>
                <th>Campo</th>
                <th>Anterior</th>
                <th>Nuevo</th>
                <th>Cambio</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((fila) => (
                <tr key={fila.campo} className={`aud-diff__fila aud-diff__fila--${fila.cambio}`}>
                  <td title={fila.campo}>{nombreCampo(fila.campo)}</td>
                  <td>
                    <del>{fila.cambio === 'agregado' ? '' : textoDeValor(fila.anterior, nombreCampo)}</del>
                  </td>
                  <td>
                    <ins>{fila.cambio === 'quitado' ? '' : textoDeValor(fila.nuevo, nombreCampo)}</ins>
                  </td>
                  <td>{NOMBRE_CAMBIO[fila.cambio]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {detalles.length > 0 ? (
          <>
            <h3>Detalles</h3>
            <dl className="aud-drawer__datos">
              {detalles.map(([clave, valor]) => (
                <div key={clave} className="aud-drawer__par">
                  <dt title={clave}>{nombreCampo(clave)}</dt>
                  <dd>{textoDeValor(valor, nombreCampo)}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
      </aside>
    </div>
  );
}
