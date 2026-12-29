import { useLayoutEffect, useRef, type ReactNode } from 'react';
import './ticket-header.css';

interface TicketHeaderProps {
  /** Código de ticket, ej. INFORME-KAPPA-014-2026 */
  code: string;
  title: string;
  meta: string;
  action?: ReactNode;
  subnav?: ReactNode;
}

/**
 * Franja de boleto fija en la parte superior de cada pantalla —
 * la identidad (cliente · proyecto · servicio · fecha) nunca se pierde
 * de vista, como el talón de un ticket real.
 */
export function TicketHeader({ code, title, meta, action, subnav }: TicketHeaderProps) {
  const franja = useRef<HTMLDivElement>(null);
  // El alto de la franja fija se publica en la pantalla que la contiene: el encabezado de las tablas se fija debajo de ella.
  useLayoutEffect(() => {
    const el = franja.current;
    const pantalla = el?.parentElement;
    if (!el || !pantalla || typeof ResizeObserver === 'undefined') return undefined;
    const medir = () => {
      const estilo = getComputedStyle(el);
      // En pantallas angostas la franja se desplaza con la página: solo queda fija la barra del menú.
      const alto = estilo.position === 'sticky' ? el.offsetHeight : parseFloat(estilo.getPropertyValue('--gf-alto-barra')) || 0;
      pantalla.style.setProperty('--gf-alto-cabecera', `${alto}px`);
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => {
      observador.disconnect();
      pantalla.style.removeProperty('--gf-alto-cabecera');
    };
  }, []);

  return (
    <div ref={franja} className="ticket-header-wrap">
      <header className="ticket-header">
        <div className="ticket-header__stub">
          <span className="ticket-header__code">{code}</span>
          <h1 className="ticket-header__title">{title}</h1>
          <p className="ticket-header__meta">{meta}</p>
        </div>
        {action ? <div className="ticket-header__action">{action}</div> : null}
      </header>
      {subnav != null && subnav !== false ? <div className="ticket-header__subnav">{subnav}</div> : null}
    </div>
  );
}
