import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import type { Errores } from '../../cliente-expediente/model/validaciones';
import { validarClaveNueva } from '../model/validaciones';
import '../../cliente-expediente/components/dialogo-estado-trabajo.css';
import { MENSAJE_CERRAR_VENTANA, confirmarSalida, useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

interface Props {
  /** Nombre completo de la persona, para el título del diálogo. */
  nombre: string;
  usuario: string;
  disparador: HTMLButtonElement;
  enviando: boolean;
  /** Error del servidor al guardar la clave. */
  error: string | null;
  onGuardar: (clave: string) => void;
  onCancelar: () => void;
}

/**
 * Asignar o cambiar la clave de acceso de una persona (GAF-96, solo el Administrador). Aplica en el navegador la
 * misma política del API y pide repetir la clave; la clave anterior, si la había, deja de servir.
 */
export function DialogoClave({ nombre, usuario, disparador, enviando, error, onGuardar, onCancelar }: Props) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const primeraEntrada = useRef<HTMLInputElement>(null);
  const [clave, setClave] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<Errores<'clave' | 'confirmacion'>>({});
  const titulo = `Asignar contraseña a ${nombre}`;

  useEffect(() => {
    const modal = dialogo.current;
    if (!modal) return;
    modal.showModal();
    primeraEntrada.current?.focus({ preventScroll: true });
    return () => {
      modal.close();
      if (disparador.isConnected) disparador.focus({ preventScroll: true });
    };
  }, [disparador]);

  useCambiosSinGuardar([clave, confirmacion], id);

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const encontrados = validarClaveNueva(clave, confirmacion);
    setErrores(encontrados);
    if (Object.keys(encontrados).length === 0) onGuardar(clave);
  }

  return (
    <dialog
      ref={dialogo}
      className="mant-dialogo-clave"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-titulo`}
      onCancel={(evento) => {
        evento.preventDefault();
        if (!enviando) confirmarSalida(onCancelar, { ambito: id, mensaje: MENSAJE_CERRAR_VENTANA });
      }}
    >
      <form className="dialogo-estado" onSubmit={guardar}>
        <p id={`${id}-titulo`} className="dialogo-estado__titulo">
          {titulo}
        </p>
        <p className="mant-barra__texto">
          Usuario {usuario}. Si ya tenía una contraseña, la nueva la reemplaza. Comuníquesela por un medio seguro.
        </p>
        {error ? (
          <p className="dialogo-estado__error" role="alert">
            {error}
          </p>
        ) : null}
        <Campo id={`${id}-clave`} label="Nueva contraseña" error={errores.clave} ayuda="Entre 12 y 128 caracteres." ancho="completo">
          <input
            {...ariaError(`${id}-clave`, errores.clave)}
            type="password"
            ref={primeraEntrada}
            autoComplete="new-password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
        </Campo>
        <Campo id={`${id}-confirmacion`} label="Repita la contraseña" error={errores.confirmacion} ancho="completo">
          <input
            {...ariaError(`${id}-confirmacion`, errores.confirmacion)}
            type="password"
            autoComplete="new-password"
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
          />
        </Campo>
        <div className="dialogo-estado__acciones">
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar contraseña'}
          </Button>
          <Button type="button" variant="secondary" onClick={onCancelar} disabled={enviando}>
            Cancelar
          </Button>
        </div>
      </form>
    </dialog>
  );
}
