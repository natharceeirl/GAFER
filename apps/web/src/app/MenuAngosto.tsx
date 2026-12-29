import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Menu, X } from 'lucide-react';
import { BotonIcono } from '../shared/ui/atoms/BotonIcono';
import { LogoGafer } from '../shared/ui/atoms/LogoGafer';

interface Props {
  /** Nombre de la sección abierta. */
  seccion: string;
  /** El menú completo; `cerrar` lo llaman las opciones que llevan a otra parte. */
  children: (cerrar: () => void, botonMenu: HTMLButtonElement | null) => ReactNode;
}

/**
 * Menú en pantallas angostas: una barra compacta con el logo, la sección y un botón que abre la navegación en un panel.
 * El panel se cierra al elegir, con Escape o al tocar fuera; el foco queda dentro mientras está abierto y vuelve al botón.
 */
export function MenuAngosto({ seccion, children }: Props) {
  const [abierto, setAbierto] = useState(false);
  const barra = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const botonMenu = () => barra.current?.querySelector<HTMLButtonElement>('.app-barra__menu') ?? null;
  const cerrar = () => setAbierto(false);

  useEffect(() => {
    const modal = panel.current;
    if (!abierto || !modal) return undefined;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.open = true;
    (modal.querySelector<HTMLElement>('[aria-current="page"]') ?? modal.querySelector('button'))?.focus({ preventScroll: true });
    return () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.open = false;
      botonMenu()?.focus({ preventScroll: true });
    };
  }, [abierto]);

  function alPulsarTecla(evento: KeyboardEvent<HTMLDialogElement>) {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      cerrar();
      return;
    }
    if (evento.key !== 'Tab') return;
    const controles = Array.from(evento.currentTarget.querySelectorAll<HTMLElement>('button:enabled'));
    const origen = evento.shiftKey ? controles.at(0) : controles.at(-1);
    const destino = evento.shiftKey ? controles.at(-1) : controles.at(0);
    if (document.activeElement === origen && destino) {
      evento.preventDefault();
      destino.focus();
    }
  }

  return (
    <>
      <header className="app-barra" ref={barra}>
        <LogoGafer ancho={62} />
        <span className="app-barra__seccion">{seccion}</span>
        <BotonIcono
          icono={Menu}
          tamano={20}
          className="app-barra__menu"
          etiqueta="Abrir menú"
          aria-haspopup="dialog"
          aria-expanded={abierto}
          onClick={() => setAbierto(true)}
        />
      </header>
      {abierto ? (
        <dialog
          ref={panel}
          className="app-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Menú"
          onCancel={(evento) => {
            evento.preventDefault();
            cerrar();
          }}
          onKeyDown={alPulsarTecla}
          onClick={(evento) => {
            if (evento.target === evento.currentTarget) cerrar();
          }}
        >
          <div className="app-panel__contenido">
            <BotonIcono icono={X} tamano={18} className="app-panel__cerrar" etiqueta="Cerrar menú" onClick={cerrar} />
            {children(cerrar, botonMenu())}
          </div>
        </dialog>
      ) : null}
    </>
  );
}
