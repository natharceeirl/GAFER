import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { Button } from '../../../shared/ui/atoms/Button';
import { LeyendaObligatorios } from '../../../shared/ui/molecules/FormFields';
import './alta-form.css';
import { confirmarSalida } from '../../../shared/lib/cambios-sin-guardar';

interface AltaFormLayoutProps {
  code: string;
  title: string;
  meta: string;
  textoConfirmar: string;
  /** Texto del botón secundario (por defecto «Cancelar»). */
  textoCancelar?: string;
  mostrarVolver?: boolean;
  cantidadErrores: number;
  mostrarErrores: boolean;
  onSubmit: () => void;
  onCancelar?: () => void;
  /** Con una operación en curso los botones quedan deshabilitados. */
  enviando?: boolean;
  /** Impide guardar sin cambiar el texto del botón (por ejemplo, mientras se sube un archivo). */
  bloqueado?: boolean;
  /** Mensaje de error para el aviso del formulario. */
  errorGeneral?: string | null;
  avisoContextual?: string | null;
  controles?: ReactNode;
  children: ReactNode;
}

function enfocarError(elemento: HTMLElement) {
  if (typeof elemento.scrollIntoView !== 'function') {
    elemento.focus();
    return;
  }

  const reducirMovimiento = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  elemento.focus({ preventScroll: true });
  elemento.scrollIntoView({ behavior: reducirMovimiento ? 'auto' : 'smooth', block: 'center' });
}

/** Hoja de alta de Mantenimiento (§7): los errores recién aparecen al intentar registrar, no mientras se escribe. */
export function AltaFormLayout({
  code,
  title,
  meta,
  textoConfirmar,
  textoCancelar = 'Cancelar',
  mostrarVolver = true,
  cantidadErrores,
  mostrarErrores,
  onSubmit,
  onCancelar,
  enviando = false,
  bloqueado = false,
  errorGeneral = null,
  avisoContextual,
  controles,
  children,
}: AltaFormLayoutProps) {
  const aviso = useRef<HTMLDivElement>(null);
  const [intentos, setIntentos] = useState(0);
  const ultimoIntento = useRef(0);
  const hayErroresDeValidacion = mostrarErrores && cantidadErrores > 0;

  useEffect(() => {
    const nuevoIntento = intentos !== ultimoIntento.current;
    ultimoIntento.current = intentos;
    if (!aviso.current || enviando || (!nuevoIntento && !errorGeneral)) return;

    const primerCampoInvalido = errorGeneral
      ? null
      : aviso.current.closest('form')?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)');
    enfocarError(primerCampoInvalido ?? aviso.current);
  }, [enviando, errorGeneral, intentos]);

  function enviar(e: FormEvent) {
    e.preventDefault();
    setIntentos((prev) => prev + 1);
    onSubmit();
  }

  return (
    <div className="alta-page">
      <TicketHeader
        code={code}
        title={title}
        meta={meta}
        action={
          mostrarVolver && onCancelar ? (
            <button type="button" className="alta-page__volver" onClick={() => confirmarSalida(onCancelar)} disabled={enviando}>
              <ArrowLeft size={16} aria-hidden="true" />
              Volver sin guardar
            </button>
          ) : null
        }
      />
      <form className="alta-form" onSubmit={enviar} noValidate>
        {avisoContextual ? <p className="alta-rapida__aviso" role="status">{avisoContextual}</p> : null}
        {controles}
        <LeyendaObligatorios />
        {hayErroresDeValidacion || errorGeneral ? (
          <div className="alta-form__resumen" role="alert" tabIndex={-1} ref={aviso}>
            {hayErroresDeValidacion ? (
              <div>
                {cantidadErrores === 1 ? 'Hay 1 campo por corregir.' : `Hay ${cantidadErrores} campos por corregir.`} Están marcados abajo.
              </div>
            ) : null}
            {errorGeneral ? <div>{errorGeneral}</div> : null}
          </div>
        ) : null}
        {children}
        <div className="alta-form__acciones">
          {onCancelar ? (
            <Button type="button" variant="secondary" onClick={onCancelar} disabled={enviando}>
              {textoCancelar}
            </Button>
          ) : null}
          <Button type="submit" variant="primary" disabled={enviando || bloqueado}>
            {enviando ? 'Guardando…' : textoConfirmar}
          </Button>
        </div>
      </form>
    </div>
  );
}
