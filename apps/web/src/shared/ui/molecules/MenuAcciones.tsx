import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { BotonIcono } from '../atoms/BotonIcono';
import './menu-acciones.css';

export interface AccionDeMenu {
  id: string;
  etiqueta: string;
  icono?: LucideIcon;
  disabled?: boolean;
  onElegir: () => void;
}

interface Props {
  /** Nombre accesible del botón y del menú: dice sobre qué actúa («Más acciones del servicio DRT en Planta Norte»). */
  etiqueta: string;
  acciones: AccionDeMenu[];
}

const MARGEN = 8;

/**
 * Acciones secundarias de una fila detrás de un botón «⋯». Flechas, Inicio y Fin recorren las opciones; Escape y elegir
 * devuelven el foco al botón. La lista se dibuja en el `body`: así no la recorta un panel plegable ni una tabla.
 */
export function MenuAcciones({ etiqueta, acciones }: Props) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const opciones = () => Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
  const enfocarBoton = () => boton.current?.querySelector('button')?.focus({ preventScroll: true });

  function cerrar(devolverFoco: boolean) {
    setAbierto(false);
    if (devolverFoco) enfocarBoton();
  }

  useLayoutEffect(() => {
    const lista = menu.current;
    if (!abierto || !lista || !boton.current) return;
    const ancla = boton.current.getBoundingClientRect();
    const { offsetWidth: ancho, offsetHeight: alto } = lista;
    const cabeAbajo = ancla.bottom + 4 + alto <= window.innerHeight - MARGEN;
    lista.style.top = `${cabeAbajo ? ancla.bottom + 4 : Math.max(MARGEN, ancla.top - 4 - alto)}px`;
    lista.style.left = `${Math.max(MARGEN, ancla.right - ancho)}px`;
    opciones()[0]?.focus({ preventScroll: true });
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return undefined;
    const alPulsar = (evento: Event) => {
      const destino = evento.target as Node;
      if (!menu.current?.contains(destino) && !boton.current?.contains(destino)) setAbierto(false);
    };
    const alMover = () => setAbierto(false);
    document.addEventListener('pointerdown', alPulsar);
    // La lista está fija en la ventana: si el contenido se desplaza, quedaría lejos de su fila.
    window.addEventListener('scroll', alMover, true);
    window.addEventListener('resize', alMover);
    return () => {
      document.removeEventListener('pointerdown', alPulsar);
      window.removeEventListener('scroll', alMover, true);
      window.removeEventListener('resize', alMover);
    };
  }, [abierto]);

  function navegar(evento: KeyboardEvent<HTMLDivElement>) {
    const lista = opciones();
    const actual = lista.indexOf(document.activeElement as HTMLButtonElement);
    let destino: number;
    switch (evento.key) {
      case 'Escape':
        evento.preventDefault();
        evento.stopPropagation();
        cerrar(true);
        return;
      case 'Tab':
        // El foco sigue su camino desde el botón, no desde el final del documento.
        cerrar(true);
        return;
      case 'ArrowDown': destino = (actual + 1) % lista.length; break;
      case 'ArrowUp': destino = (actual - 1 + lista.length) % lista.length; break;
      case 'Home': destino = 0; break;
      case 'End': destino = lista.length - 1; break;
      default: return;
    }
    evento.preventDefault();
    lista[destino]?.focus();
  }

  return (
    <span ref={boton} className="menu-acciones">
      <BotonIcono
        icono={MoreHorizontal}
        etiqueta={etiqueta}
        title="Más acciones"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={() => setAbierto((v) => !v)}
        onKeyDown={(evento) => {
          if (evento.key !== 'ArrowDown') return;
          evento.preventDefault();
          setAbierto(true);
        }}
      />
      {abierto
        ? createPortal(
            <div ref={menu} id={id} role="menu" aria-label={etiqueta} className="menu-acciones__lista" onKeyDown={navegar}>
              {acciones.map(({ id: accion, etiqueta: texto, icono: Icono, disabled, onElegir }) => (
                <button
                  key={accion}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  aria-disabled={disabled || undefined}
                  onClick={() => {
                    if (disabled) return;
                    // Antes de actuar: un diálogo que se abra recordará el botón como su origen.
                    cerrar(true);
                    onElegir();
                  }}
                >
                  {Icono ? <Icono size={16} aria-hidden="true" /> : null}
                  {texto}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
