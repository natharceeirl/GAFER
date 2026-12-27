import { useEffect, useId, useRef } from 'react';
import { Button } from '../atoms/Button';
import './confirm-dialog.css';

export interface ConfirmDialogProps {
  abierto: boolean;
  titulo: string;
  mensaje: string;
  etiquetaConfirmar?: string;
  etiquetaCancelar?: string;
  variante?: 'peligro' | 'primario';
  cargando?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function ConfirmDialog({
  abierto,
  titulo,
  mensaje,
  etiquetaConfirmar = 'Confirmar',
  etiquetaCancelar = 'Cancelar',
  variante = 'primario',
  cargando = false,
  onConfirmar,
  onCancelar,
}: ConfirmDialogProps) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const botonCancelar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const modal = dialogo.current;
    if (!abierto || !modal) return;

    const disparador = document.activeElement;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.open = true;

    const focoInicial = botonCancelar.current?.disabled ? tituloRef.current : botonCancelar.current;
    focoInicial?.focus({ preventScroll: true });

    return () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.open = false;
      if (disparador instanceof HTMLElement && disparador.isConnected) {
        disparador.focus({ preventScroll: true });
      }
    };
  }, [abierto]);

  if (!abierto) return null;

  function cancelar() {
    if (!cargando) onCancelar();
  }

  return (
    <dialog
      ref={dialogo}
      className="confirm-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-mensaje`}
      aria-busy={cargando}
      onCancel={(evento) => {
        evento.preventDefault();
        cancelar();
      }}
      onKeyDown={(evento) => {
        if (evento.key !== 'Escape' || evento.defaultPrevented) return;
        evento.preventDefault();
        cancelar();
      }}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) cancelar();
      }}
    >
      <div className="confirm-dialog__panel">
        <h2 ref={tituloRef} id={`${id}-titulo`} className="confirm-dialog__titulo" tabIndex={-1}>
          {titulo}
        </h2>
        <p id={`${id}-mensaje`} className="confirm-dialog__mensaje">{mensaje}</p>
        <div className="confirm-dialog__acciones">
          <button ref={botonCancelar} className="btn btn--secondary" type="button" disabled={cargando} onClick={cancelar}>
            {etiquetaCancelar}
          </button>
          <Button
            type="button"
            className={variante === 'peligro' ? 'confirm-dialog__confirmar--peligro' : undefined}
            disabled={cargando}
            onClick={onConfirmar}
          >
            {etiquetaConfirmar}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
