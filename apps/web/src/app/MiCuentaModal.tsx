import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { UsuarioSesion } from '@gafer/contracts';
import { X } from 'lucide-react';
import { NOMBRE_ROL, type Rol } from '../features/auth/model/roles';
import { asignarClavePersonal } from '../features/mantenimiento/api/personal-api';
import { validarClaveNueva } from '../features/mantenimiento/model/validaciones';
import { mensajeDeError } from '../shared/api/errores';
import { toast } from '../shared/lib/toast';
import { Button } from '../shared/ui/atoms/Button';
import { Campo, ariaError } from '../shared/ui/molecules/FormFields';
import '../shared/ui/molecules/confirm-dialog.css';
import { MENSAJE_CERRAR_VENTANA, confirmarSalida, useCambiosSinGuardar } from '../shared/lib/cambios-sin-guardar';

interface Props {
  usuario: UsuarioSesion;
  rol: Rol;
  nombre: string;
  disparador: HTMLButtonElement;
  onCerrar: () => void;
  onAbrirPersonal: () => void;
}

export function MiCuentaModal({ usuario, rol, nombre, disparador, onCerrar, onAbrirPersonal }: Props) {
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const botonCerrar = useRef<HTMLButtonElement>(null);
  const entradaClave = useRef<HTMLInputElement>(null);
  const entradaConfirmacion = useRef<HTMLInputElement>(null);
  const [clave, setClave] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<ReturnType<typeof validarClaveNueva>>({});
  const [guardando, setGuardando] = useState(false);

  useLayoutEffect(() => {
    const modal = dialogo.current;
    if (!modal) return;

    if (typeof modal.showModal === 'function') modal.showModal();
    else modal.open = true;
    botonCerrar.current?.focus({ preventScroll: true });

    return () => {
      if (typeof modal.close === 'function') modal.close();
      else modal.open = false;
      if (disparador.isConnected) disparador.focus({ preventScroll: true });
    };
  }, [disparador]);

  useEffect(() => {
    if (errores.clave) entradaClave.current?.focus();
    else if (errores.confirmacion) entradaConfirmacion.current?.focus();
  }, [errores]);

  useCambiosSinGuardar([clave, confirmacion], id);

  function cerrar() {
    if (!guardando) confirmarSalida(onCerrar, { ambito: id, mensaje: MENSAJE_CERRAR_VENTANA });
  }

  function gestionarTecla(evento: KeyboardEvent<HTMLDialogElement>) {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      cerrar();
    }
    if (evento.key !== 'Tab' || typeof evento.currentTarget.showModal === 'function') return;

    // El modo de compatibilidad mantiene el foco dentro del diálogo.
    const controles = Array.from(evento.currentTarget.querySelectorAll<HTMLElement>('button:enabled, input:enabled'));
    const origen = evento.shiftKey ? controles.at(0) : controles.at(-1);
    const destino = evento.shiftKey ? controles.at(-1) : controles.at(0);
    if (evento.target === origen && destino) {
      evento.preventDefault();
      destino.focus();
    }
  }

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;

    const encontrados = validarClaveNueva(clave, confirmacion);
    setErrores(encontrados);
    if (encontrados.clave || encontrados.confirmacion) return;

    setGuardando(true);
    try {
      await asignarClavePersonal(usuario.id, clave);
      setClave('');
      setConfirmacion('');
      toast.exito('Contraseña actualizada.');
    } catch (error) {
      toast.error(mensajeDeError(error));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className="confirm-dialog mi-cuenta"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-titulo`}
      onCancel={(evento) => {
        evento.preventDefault();
        cerrar();
      }}
      onKeyDown={gestionarTecla}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) cerrar();
      }}
    >
      <div className="confirm-dialog__panel mi-cuenta__panel">
        <header className="mi-cuenta__cabecera">
          <h2 id={`${id}-titulo`} className="confirm-dialog__titulo">Mi cuenta</h2>
          <button
            ref={botonCerrar}
            type="button"
            className="mi-cuenta__cerrar"
            aria-label="Cerrar Mi cuenta"
            title="Cerrar Mi cuenta"
            disabled={guardando}
            onClick={cerrar}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <dl className="mi-cuenta__datos">
          {nombre ? (
            <div>
              <dt>Nombre</dt>
              <dd>{nombre}</dd>
            </div>
          ) : null}
          <div>
            <dt>Usuario</dt>
            <dd>{usuario.usuario}</dd>
          </div>
          <div>
            <dt>Rol</dt>
            <dd>{NOMBRE_ROL[rol]}</dd>
          </div>
        </dl>
        {rol === 'ADMINISTRADOR' ? (
          <>
            <form className="mi-cuenta__formulario" aria-labelledby={`${id}-cambiar`} aria-busy={guardando} onSubmit={guardar} noValidate>
              <h3 id={`${id}-cambiar`}>Cambiar mi contraseña</h3>
              <Campo id={`${id}-clave`} label="Nueva contraseña" error={errores.clave} ayuda="Entre 12 y 128 caracteres.">
                <input
                  {...ariaError(`${id}-clave`, errores.clave)}
                  ref={entradaClave}
                  type="password"
                  name="clave"
                  autoComplete="new-password"
                  required
                  readOnly={guardando}
                  value={clave}
                  onChange={(evento) => setClave(evento.target.value)}
                />
              </Campo>
              <Campo id={`${id}-confirmacion`} label="Confirmar contraseña" error={errores.confirmacion}>
                <input
                  {...ariaError(`${id}-confirmacion`, errores.confirmacion)}
                  ref={entradaConfirmacion}
                  type="password"
                  name="confirmacion"
                  autoComplete="new-password"
                  required
                  readOnly={guardando}
                  value={confirmacion}
                  onChange={(evento) => setConfirmacion(evento.target.value)}
                />
              </Campo>
              <Button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar contraseña'}</Button>
            </form>
            <Button type="button" variant="secondary" disabled={guardando} onClick={onAbrirPersonal}>
              Gestionar usuarios y personal
            </Button>
          </>
        ) : (
          <p className="mi-cuenta__aviso">Para restablecer su contraseña, solicítelo al Administrador.</p>
        )}
      </div>
    </dialog>
  );
}
