import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, X } from 'lucide-react';
import type { TecnicoProgramable } from '@gafer/contracts';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { cambiosDeVisita, validarEdicion, type DatosEdicion, type VisitaProgramacion } from '../model/programacion';
import { useActualizarVisita, useCancelarVisita } from '../api/use-programacion';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';

/** Texto de un error del servidor: en un 400 junta los mensajes por campo. */
function textoDeError(error: unknown): string {
  if (error instanceof ErrorApi && error.tipo === 'validacion') return error.mensajes.join(' ');
  return mensajeDeError(error);
}

interface Props {
  visita: VisitaProgramacion;
  tecnicos: TecnicoProgramable[];
  hoy: string;
}

type Modo = 'ver' | 'editar' | 'cancelar';

/** Una visita de la agenda con sus acciones: reprogramar o cambiar el titular, y cancelar (GAF-72). */
export function AccionesVisita({ visita, tecnicos, hoy }: Props) {
  const [modo, setModo] = useState<Modo>('ver');
  const [edicion, setEdicion] = useState<DatosEdicion>({ fecha: visita.fecha, hora: visita.hora, tecnicoTitularId: visita.tecnicoTitularId ?? '' });
  const [intentado, setIntentado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const botonCancelar = useRef<HTMLButtonElement | null>(null);
  const actualizar = useActualizarVisita();
  const cancelar = useCancelarVisita();

  useEffect(() => {
    const modal = dialogo.current;
    if (modo === 'cancelar' && modal && !modal.open) modal.showModal();
  }, [modo, visita.editable]);

  const errores = intentado ? validarEdicion(edicion, visita, hoy) : {};
  // El titular actual puede haber quedado inactivo: se mantiene como opción para no perderlo sin querer.
  const opcionesTitular =
    visita.tecnicoTitularId && !tecnicos.some((t) => t.id === visita.tecnicoTitularId)
      ? [...tecnicos, { id: visita.tecnicoTitularId, nombreCompleto: visita.tecnicoTitularNombre ?? 'Titular actual' }]
      : tecnicos;

  function abrir(nuevo: Modo) {
    setModo(nuevo);
    setEdicion({ fecha: visita.fecha, hora: visita.hora, tecnicoTitularId: visita.tecnicoTitularId ?? '' });
    setIntentado(false);
    setAviso(null);
    actualizar.reset();
    if (!cancelar.isPending) cancelar.reset();
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(validarEdicion(edicion, visita, hoy)).length > 0) return;
    const cambios = cambiosDeVisita(visita, edicion);
    if (!cambios) {
      setAviso('No hay cambios para guardar.');
      return;
    }
    try {
      await actualizar.mutateAsync({ id: visita.id, cambios });
      toast.exito('Visita actualizada.');
      setModo('ver');
    } catch (error) {
      toast.error(textoDeError(error));
    }
  }

  function cerrarCancelacion() {
    if (!dialogo.current?.open) return;
    dialogo.current.close();
    setModo('ver');
    botonCancelar.current?.focus();
  }

  async function confirmarCancelacion() {
    try {
      await cancelar.mutateAsync(visita.id);
      cerrarCancelacion();
      toast.exito('Visita cancelada.');
    } catch {
      // El error queda en el diálogo de cancelación.
    }
  }

  const ids = (campo: string) => `prog-${campo}-${visita.id}`;
  return visita.origen === 'ATENCION_EN_SEDE' ? (
      <p className="prog-fila__nota">Atención ya realizada en la sede, sin visita programada: no se puede cambiar</p>
    ) : !visita.editable ? (
      <p className="prog-fila__nota">Con inspección iniciada: no se puede cambiar</p>
    ) : modo !== 'editar' ? (
      <div className="dt-acciones">
        <Button type="button" variant="secondary" aria-label="Editar" title="Editar" onClick={() => abrir('editar')}>
          <Pencil size={16} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          aria-label="Cancelar visita"
          title="Cancelar visita"
          aria-haspopup="dialog"
          onClick={(e) => {
            botonCancelar.current = e.currentTarget;
            abrir('cancelar');
          }}
        >
          <X size={16} aria-hidden="true" />
        </Button>
        {modo === 'cancelar' ? createPortal(
          <dialog
            ref={dialogo}
            className="prog-cancelacion"
            role="dialog"
            aria-modal="true"
            aria-labelledby={ids('cancelacion-titulo')}
            aria-describedby={ids('cancelacion-descripcion')}
            onCancel={(e) => {
              e.preventDefault();
              cerrarCancelacion();
            }}
          >
            <h2 id={ids('cancelacion-titulo')}>¿Cancelar esta visita?</h2>
            <p id={ids('cancelacion-descripcion')}>El técnico dejará de verla en su agenda.</p>
            {cancelar.isError ? (
              <p className="prog-error" role="alert">{textoDeError(cancelar.error)}</p>
            ) : null}
            <div className="prog-form__acciones">
              <Button type="button" variant="secondary" onClick={cerrarCancelacion}>
                No, volver
              </Button>
              <Button type="button" disabled={cancelar.isPending} onClick={() => void confirmarCancelacion()}>
                {cancelar.isPending ? 'Cancelando…' : 'Sí, cancelar visita'}
              </Button>
            </div>
          </dialog>,
          document.body,
        ) : null}
      </div>
    ) : (
      <form className="prog-edicion" onSubmit={guardar} noValidate aria-label={`Editar visita de las ${visita.hora}`}>
        <Campo id={ids('fecha')} label="Nueva fecha" error={errores.fecha} obligatorio>
          <CampoFecha
            {...ariaError(ids('fecha'), errores.fecha)}
            required
            valor={edicion.fecha}
            onCambiar={(fecha) => setEdicion((p) => ({ ...p, fecha }))}
          />
        </Campo>
        <Campo id={ids('hora')} label="Nueva hora" error={errores.hora} obligatorio>
          <input
            {...ariaError(ids('hora'), errores.hora)}
            type="time"
            required
            value={edicion.hora}
            onChange={(e) => setEdicion((p) => ({ ...p, hora: e.target.value }))}
          />
        </Campo>
        <Campo id={ids('titular')} label="Técnico titular" ancho="completo">
          <select
            id={ids('titular')}
            value={edicion.tecnicoTitularId}
            onChange={(e) => setEdicion((p) => ({ ...p, tecnicoTitularId: e.target.value }))}
          >
            <option value="">Sin titular</option>
            {opcionesTitular.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombreCompleto}
              </option>
            ))}
          </select>
        </Campo>
        {aviso ? <p className="prog-fila__nota">{aviso}</p> : null}
        {actualizar.isError ? (
          <p className="prog-error" role="alert">
            {textoDeError(actualizar.error)}
          </p>
        ) : null}
        <div className="prog-fila__acciones">
          <Button type="submit" disabled={actualizar.isPending}>
            {actualizar.isPending ? 'Guardando…' : 'Guardar cambios'}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setModo('ver')}>
            Cerrar
          </Button>
        </div>
      </form>
    );
}
