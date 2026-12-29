import { useId, useRef, type ReactNode } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import './pasos-alta-rapida.css';

/**
 * Pasos del alta rápida. El plano es el paso 4, opcional y solo para desratización: se anuncia desde el inicio para
 * que no sorprenda. El resumen (valor 4 de `paso`, por compatibilidad) cierra el alta sin número.
 */
const PASOS = [
  { paso: 1, numero: 1, nombre: 'Cliente' },
  { paso: 2, numero: 2, nombre: 'Sede' },
  { paso: 3, numero: 3, nombre: 'Servicio' },
  { paso: 'plano', numero: 4, nombre: 'Plano (opcional, solo desratización)' },
  { paso: 4, numero: null, nombre: 'Resumen' },
] as const;
const TOTAL_PASOS = 4;
const ORDEN: Record<string, number> = { 1: 1, 2: 2, 3: 3, plano: 4, 4: 5 };

function contador(paso: (typeof PASOS)[number]['paso']) {
  if (paso === 'plano') return `Paso 4 de ${TOTAL_PASOS} (opcional, solo desratización)`;
  if (paso === 4) return 'Resumen del alta';
  return `Paso ${paso} de ${TOTAL_PASOS}`;
}

interface Props {
  paso: (typeof PASOS)[number]['paso'];
  cambiosPendientes?: boolean;
  onVolverLista?: () => void;
  onVerExpediente?: () => void;
  enviando?: boolean;
  children: ReactNode;
}

export function PasosAltaRapida({ paso, cambiosPendientes = false, onVolverLista, onVerExpediente, enviando = false, children }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const id = useId();
  const confirmarSalida = cambiosPendientes || paso === 2 || paso === 3 || paso === 'plano';

  return (
    <div className="alta-rapida">
      <header className="alta-rapida__encabezado">
        <nav className="alta-rapida__pasos" aria-label="Alta rápida de cliente">
          <span className="alta-rapida__contador">{contador(paso)}</span>
          <ol className="alta-rapida__lista" role="list">
            {PASOS.map((p) => {
              const hecho = p.paso !== 'plano' && ORDEN[String(p.paso)] < ORDEN[String(paso)];
              const estado = p.paso === paso ? 'actual' : hecho ? 'hecho' : 'pendiente';
              const opcional = p.paso === 'plano';
              return (
                <li
                  key={p.nombre}
                  className={`alta-rapida__paso alta-rapida__paso--${estado}${opcional ? ' alta-rapida__paso--opcional' : ''}`}
                  aria-current={estado === 'actual' ? 'step' : undefined}
                >
                  {p.numero !== null ? <span aria-hidden="true">{p.numero}. </span> : null}
                  {p.nombre}
                </li>
              );
            })}
          </ol>
        </nav>
        {onVolverLista ? (
          <div className="alta-rapida__acciones">
            <Button
              type="button"
              variant="secondary"
              disabled={enviando}
              onClick={(e) => {
                if (confirmarSalida) {
                  e.currentTarget.focus();
                  dialogo.current?.showModal();
                } else {
                  onVolverLista();
                }
              }}
            >
              Volver a la lista de clientes
            </Button>
            {onVerExpediente ? (
              <Button type="button" variant="secondary" onClick={onVerExpediente} disabled={enviando}>
                Ver expediente
              </Button>
            ) : null}
          </div>
        ) : null}
      </header>
      {children}
      {onVolverLista && confirmarSalida ? (
        <dialog ref={dialogo} className="alta-rapida__dialogo" aria-labelledby={`${id}-titulo`} aria-describedby={`${id}-detalle`}>
          <h2 id={`${id}-titulo`}>¿Salir del alta rápida?</h2>
          <p id={`${id}-detalle`}>
            {paso === 1
              ? 'Perderá los datos que aún no ha guardado.'
              : 'Se conservará lo que ya registró y se perderán los datos sin guardar.'}
          </p>
          <div className="alta-rapida__acciones">
            <Button type="button" variant="secondary" onClick={() => dialogo.current?.close()}>
              Seguir con el alta
            </Button>
            <Button type="button" onClick={onVolverLista}>
              Salir a la lista
            </Button>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
