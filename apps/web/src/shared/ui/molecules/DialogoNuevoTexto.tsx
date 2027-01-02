import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { mensajeDeError } from '../../api/errores';
import { Button } from '../atoms/Button';
import { Campo, ariaError } from './FormFields';
import './confirm-dialog.css';
import './dialogo-nuevo-texto.css';
import { MENSAJE_CERRAR_VENTANA, confirmarSalida, useAvisarCambios } from '../../lib/cambios-sin-guardar';

interface Props {
  titulo: string;
  etiqueta: string;
  mensajeVacio: string;
  textoGuardar: string;
  ayuda?: string;
  largoMaximo?: number;
  onGuardar: (texto: string) => Promise<void>;
  onCerrar: () => void;
}

/**
 * Diálogo para agregar un texto a una lista (giro, distrito, proveedor) sin salir del formulario en curso. Se dibuja
 * fuera del formulario que lo abre y su envío no se propaga: un `<form>` no puede ir dentro de otro.
 */
export function DialogoNuevoTexto({ titulo, etiqueta, mensajeVacio, textoGuardar, ayuda, largoMaximo, onGuardar, onCerrar }: Props) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [nombre, setNombre] = useState('');
  const [error, setError] = useState<string>();
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const modal = dialogo.current;
    if (!modal) return;
    const disparador = document.activeElement;
    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.open = true;
    campo.current?.focus();
    return () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.open = false;
      if (disparador instanceof HTMLElement && disparador.isConnected) disparador.focus({ preventScroll: true });
    };
  }, []);

  useAvisarCambios(nombre.trim() !== '', id);

  function cerrar() {
    if (!guardando) confirmarSalida(onCerrar, { ambito: id, mensaje: MENSAJE_CERRAR_VENTANA });
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    evento.stopPropagation();
    if (guardando) return;
    const texto = nombre.trim();
    if (!texto) {
      setError(mensajeVacio);
      campo.current?.focus();
      return;
    }
    setError(undefined);
    setGuardando(true);
    try {
      await onGuardar(texto);
      onCerrar();
    } catch (motivo) {
      setError(mensajeDeError(motivo));
      setGuardando(false);
    }
  }

  return createPortal(
    <dialog
      ref={dialogo}
      className="confirm-dialog"
      aria-modal="true"
      aria-labelledby={`${id}-titulo`}
      onCancel={(evento) => { evento.preventDefault(); cerrar(); }}
      onKeyDown={(evento) => {
        if (evento.key === 'Escape') {
          evento.preventDefault();
          evento.stopPropagation();
          cerrar();
        }
      }}
      onClick={(evento) => { if (evento.target === evento.currentTarget) cerrar(); }}
    >
      <form className="confirm-dialog__panel dialogo-texto" onSubmit={guardar} noValidate aria-busy={guardando}>
        <div className="dialogo-texto__encabezado">
          <h2 id={`${id}-titulo`} className="confirm-dialog__titulo">{titulo}</h2>
          <Button type="button" variant="secondary" aria-label="Cerrar" disabled={guardando} onClick={cerrar}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
        <Campo id={`${id}-nombre`} label={etiqueta} obligatorio error={error} ayuda={ayuda}>
          <input
            {...ariaError(`${id}-nombre`, error)}
            ref={campo}
            type="text"
            required
            maxLength={largoMaximo}
            readOnly={guardando}
            value={nombre}
            onChange={(evento) => { setNombre(evento.target.value); setError(undefined); }}
          />
        </Campo>
        <div className="confirm-dialog__acciones">
          <Button type="button" variant="secondary" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : textoGuardar}</Button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
