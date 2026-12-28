import { useId, useRef, type ReactNode } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import './pasos-alta-rapida.css';

const PASOS = [[1, 'Cliente'], [2, 'Sede'], [3, 'Servicio'], ['plano', 'Plano (opcional)'], [4, 'Resumen']] as const;
const TOTAL_PASOS_PRINCIPALES = PASOS.length - 1;

interface Props {
  paso: (typeof PASOS)[number][0];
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
          <span className="alta-rapida__contador">
            {paso === 'plano' ? 'Paso opcional' : `Paso ${paso} de ${TOTAL_PASOS_PRINCIPALES}`}
          </span>
          <ol className="alta-rapida__lista" role="list">
            {PASOS.filter(([numero]) => numero !== 'plano' || paso === 'plano').map(([numero, nombre]) => {
              const hecho = typeof numero === 'number' && numero < (paso === 'plano' ? 4 : paso);
              const estado = numero === paso ? 'actual' : hecho ? 'hecho' : 'pendiente';
              return (
                <li key={nombre} className={`alta-rapida__paso alta-rapida__paso--${estado}`} aria-current={estado === 'actual' ? 'step' : undefined}>
                  {numero !== 'plano' ? <span aria-hidden="true">{numero}. </span> : null}
                  {nombre}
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
