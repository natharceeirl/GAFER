import { useId, useState, type ReactNode } from 'react';
import './fold-panel.css';

interface FoldPanelProps {
  label: string;
  defaultOpen?: boolean;
  /** Avisa al abrir o cerrar: un contenido pesado puede dibujarse recién al abrirse. */
  onToggle?: (abierto: boolean) => void;
  /** Botón en la línea del título, fuera del que abre y cierra. */
  accion?: ReactNode;
  children: ReactNode;
}

/**
 * Registros densos (expediente de cliente, historial de estación) se
 * despliegan como un legajo que se desdobla desde el pliegue superior
 * — un giro real en el eje X con perspectiva, no un acordeón que
 * desliza verticalmente con un chevron disfrazado.
 */
export function FoldPanel({ label, defaultOpen = false, onToggle, accion, children }: FoldPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  return (
    <div className={`fold-panel ${open ? 'fold-panel--open' : ''}`}>
      <div className="fold-panel__linea">
        <button
          type="button"
          className="fold-panel__pull"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            setOpen(!open);
            onToggle?.(!open);
          }}
        >
          <span className="fold-panel__tab" aria-hidden="true" />
          {label}
        </button>
        {accion ? <div className="fold-panel__accion">{accion}</div> : null}
      </div>
      <div className="fold-panel__crease" aria-hidden="true" />
      <div className="fold-panel__stage" aria-hidden={!open}>
        <div id={panelId} className="fold-panel__leaf">
          <div className="fold-panel__body">{children}</div>
        </div>
      </div>
    </div>
  );
}
