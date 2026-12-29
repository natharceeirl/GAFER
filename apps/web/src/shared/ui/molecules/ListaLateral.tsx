import { useId, type ReactNode } from 'react';
import './lista-lateral.css';

export interface OpcionListaLateral<Id extends string> {
  id: Id;
  titulo: string;
  /** Número de elementos de la lista, junto a su nombre. */
  cantidad: number;
}

interface Props<Id extends string> {
  /** Nombre accesible de la navegación («Catálogos de texto»). */
  etiqueta: string;
  /** Etiqueta visible del selector en pantallas angostas («Catálogo»). */
  etiquetaSelector: string;
  opciones: ReadonlyArray<OpcionListaLateral<Id>>;
  activa: Id;
  onElegir: (id: Id) => void;
  children: ReactNode;
}

/**
 * Varias listas del mismo tipo, una a la vez: a la izquierda sus nombres con la cantidad de elementos y a la derecha el
 * contenido de la elegida. En pantallas angostas los nombres pasan a un selector (el CSS deja visible uno de los dos).
 */
export function ListaLateral<Id extends string>({ etiqueta, etiquetaSelector, opciones, activa, onElegir, children }: Props<Id>) {
  const idSelector = useId();
  return (
    <div className="lista-lateral">
      <nav className="lista-lateral__nav" aria-label={etiqueta}>
        <ul role="list">
          {opciones.map(({ id, titulo, cantidad }) => (
            <li key={id}>
              <button type="button" aria-current={id === activa ? 'true' : undefined} onClick={() => onElegir(id)}>
                <span>{titulo}</span>
                <span className="lista-lateral__cantidad tabular">{cantidad}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="lista-lateral__selector">
        <label htmlFor={idSelector}>{etiquetaSelector}</label>
        <select id={idSelector} value={activa} onChange={(e) => onElegir(e.target.value as Id)}>
          {opciones.map(({ id, titulo, cantidad }) => (
            <option key={id} value={id}>
              {`${titulo} (${cantidad})`}
            </option>
          ))}
        </select>
      </div>
      <div className="lista-lateral__contenido">{children}</div>
    </div>
  );
}
