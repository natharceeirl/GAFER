import { useId, useState } from 'react';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import type { Errores } from '../../cliente-expediente/model/validaciones';
import { validarClaveNueva } from '../model/validaciones';
import '../../cliente-expediente/components/dialogo-estado-trabajo.css';

interface Props {
  /** Nombre completo de la persona, para el título del diálogo. */
  nombre: string;
  usuario: string;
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
export function DialogoClave({ nombre, usuario, enviando, error, onGuardar, onCancelar }: Props) {
  const id = useId();
  const [clave, setClave] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<Errores<'clave' | 'confirmacion'>>({});
  const titulo = `Asignar clave a ${nombre}`;

  function guardar() {
    const encontrados = validarClaveNueva(clave, confirmacion);
    setErrores(encontrados);
    if (Object.keys(encontrados).length === 0) onGuardar(clave);
  }

  return (
    <div className="dialogo-estado" role="dialog" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="dialogo-estado__titulo">
        {titulo}
      </p>
      <p className="mant-barra__texto">
        Usuario {usuario}. Si ya tenía una clave, la nueva la reemplaza. Comuníquesela por un medio seguro.
      </p>
      {error ? (
        <p className="dialogo-estado__error" role="alert">
          {error}
        </p>
      ) : null}
      <Campo id={`${id}-clave`} label="Nueva clave" error={errores.clave} ayuda="Entre 12 y 128 caracteres." ancho="completo">
        <input
          {...ariaError(`${id}-clave`, errores.clave)}
          type="password"
          autoFocus
          autoComplete="new-password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
        />
      </Campo>
      <Campo id={`${id}-confirmacion`} label="Repita la clave" error={errores.confirmacion} ancho="completo">
        <input
          {...ariaError(`${id}-confirmacion`, errores.confirmacion)}
          type="password"
          autoComplete="new-password"
          value={confirmacion}
          onChange={(e) => setConfirmacion(e.target.value)}
        />
      </Campo>
      <div className="dialogo-estado__acciones">
        <Button type="button" onClick={guardar} disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar clave'}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
