import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cerrarToast, useToasts, type AvisoToast } from '../../lib/toast';
import './toast.css';

const ICONOS = { exito: CheckCircle2, error: AlertCircle, info: Info };

function Aviso({ id, tipo, mensaje, vence }: AvisoToast) {
  useEffect(() => {
    const temporizador = window.setTimeout(() => cerrarToast(id), Math.max(0, vence - Date.now()));
    return () => window.clearTimeout(temporizador);
  }, [id, vence]);

  const Icono = ICONOS[tipo];
  return (
    <div className={`toast toast--${tipo}`}>
      <div className="toast__contenido" role={tipo === 'error' ? 'alert' : 'status'}>
        <Icono size={18} aria-hidden="true" />
        <span>{mensaje}</span>
      </div>
      <button type="button" className="toast__cerrar" aria-label="Cerrar notificación" onClick={() => cerrarToast(id)}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function PilaToasts({ avisos }: { avisos: AvisoToast[] }) {
  const [modal, setModal] = useState<HTMLDialogElement | null>(null);

  useLayoutEffect(() => {
    if (!window.CSS?.supports?.('selector(dialog:modal)')) return;

    // Los diálogos nativos ocupan la capa superior y dejan inerte el resto del documento.
    function actualizarModal() {
      const dialogos = document.querySelectorAll<HTMLDialogElement>('dialog:modal');
      setModal(Array.from(dialogos).at(-1) ?? null);
    }

    actualizarModal();
    const observador = new MutationObserver(actualizarModal);
    observador.observe(document.body, { attributes: true, attributeFilter: ['open'], childList: true, subtree: true });
    return () => observador.disconnect();
  }, []);

  const pila = (
    <div className="toast-stack">
      {avisos.map((aviso) => <Aviso key={aviso.id} {...aviso} />)}
    </div>
  );
  return modal ? createPortal(pila, modal) : pila;
}

export function ToastContainer() {
  const avisos = useToasts((estado) => estado.toasts);
  return avisos.length ? <PilaToasts avisos={avisos} /> : null;
}
