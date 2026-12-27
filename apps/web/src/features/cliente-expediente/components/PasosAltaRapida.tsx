import type { ReactNode } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import './pasos-alta-rapida.css';

const PASOS = ['Cliente', 'Sede', 'Servicio', 'Resumen'];

interface Props {
  paso: 1 | 2 | 3 | 4;
  /** Confirmación de lo que se acaba de guardar en el paso anterior. */
  aviso?: string | null;
  onVolverLista?: () => void;
  onVerExpediente?: () => void;
  enviando?: boolean;
  children: ReactNode;
}

export function PasosAltaRapida({ paso, aviso = null, onVolverLista, onVerExpediente, enviando = false, children }: Props) {
  return (
    <div className="alta-rapida">
      <header className="alta-rapida__encabezado">
        <nav className="alta-rapida__pasos" aria-label="Alta rápida de cliente">
          <span className="alta-rapida__contador">
            Paso {paso} de {PASOS.length}
          </span>
          <ol className="alta-rapida__lista" role="list">
            {PASOS.map((nombre, i) => {
              const numero = i + 1;
              const estado = numero < paso ? 'hecho' : numero === paso ? 'actual' : 'pendiente';
              return (
                <li key={nombre} className={`alta-rapida__paso alta-rapida__paso--${estado}`} aria-current={estado === 'actual' ? 'step' : undefined}>
                  <span aria-hidden="true">{numero}. </span>
                  {nombre}
                </li>
              );
            })}
          </ol>
        </nav>
        {onVolverLista ? (
          <div className="alta-rapida__acciones">
            <Button type="button" variant="secondary" onClick={onVolverLista} disabled={enviando}>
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
      {aviso ? (
        <p className="alta-rapida__aviso" role="status">
          {aviso}
        </p>
      ) : null}
      {children}
    </div>
  );
}
