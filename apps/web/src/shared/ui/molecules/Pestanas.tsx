import type { KeyboardEvent } from 'react';
import './pestanas.css';

interface Props<Id extends string> {
  etiqueta: string;
  /** Prefijo de los id: cada pestaña es `<prefijo>-tab-<id>` y controla el panel `<prefijo>-panel-<id>`. */
  prefijo: string;
  pestanas: ReadonlyArray<{ id: Id; etiqueta: string }>;
  activa: Id;
  onElegir: (id: Id) => void;
}

/** Pestañas de un panel, con el estilo de las del expediente y el inventario. Flechas, Inicio y Fin cambian de pestaña. */
export function Pestanas<Id extends string>({ etiqueta, prefijo, pestanas, activa, onElegir }: Props<Id>) {
  function navegar(evento: KeyboardEvent<HTMLDivElement>) {
    const total = pestanas.length;
    const indice = pestanas.findIndex(({ id }) => id === activa);
    let destino: number;
    switch (evento.key) {
      case 'Home': destino = 0; break;
      case 'End': destino = total - 1; break;
      case 'ArrowLeft': destino = (indice + total - 1) % total; break;
      case 'ArrowRight': destino = (indice + 1) % total; break;
      default: return;
    }
    evento.preventDefault();
    evento.currentTarget.querySelectorAll('button')[destino]?.focus({ preventScroll: true });
    onElegir(pestanas[destino].id);
  }

  return (
    <div className="pestanas" role="tablist" aria-label={etiqueta} onKeyDown={navegar}>
      {pestanas.map(({ id, etiqueta: texto }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`${prefijo}-tab-${id}`}
          aria-controls={`${prefijo}-panel-${id}`}
          aria-selected={id === activa}
          tabIndex={id === activa ? 0 : -1}
          onClick={() => onElegir(id)}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}
