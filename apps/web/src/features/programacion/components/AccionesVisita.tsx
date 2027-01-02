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
import { etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';
import { MENSAJE_CERRAR_VENTANA, confirmarSalida, useAvisarCambios } from '../../../shared/lib/cambios-sin-guardar';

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
  /** Botón que abrió el diálogo: recupera el foco al cerrarlo. */
  const disparador = useRef<HTMLButtonElement | null>(null);
  const actualizar = useActualizarVisita();
  const cancelar = useCancelarVisita();

  useEffect(() => {
    const modal = dialogo.current;
    if (modo === 'ver' || !modal || modal.open) return;
    modal.showModal();
    if (modo === 'editar') modal.querySelector<HTMLInputElement>('input[type="date"]')?.focus();
  }, [modo, visita.editable]);

  const ambito = `visita-${visita.id}`;
  useAvisarCambios(modo === 'editar' && cambiosDeVisita(visita, edicion) !== null, ambito);

  const errores = intentado ? validarEdicion(edicion, visita, hoy) : {};
  // El titular actual puede haber quedado inactivo: se mantiene como opción para no perderlo sin querer.
  const opcionesTitular =
    visita.tecnicoTitularId && !tecnicos.some((t) => t.id === visita.tecnicoTitularId)
      ? [...tecnicos, { id: visita.tecnicoTitularId, nombreCompleto: visita.tecnicoTitularNombre ?? 'Titular actual' }]
      : tecnicos;

  function abrir(nuevo: Modo, boton: HTMLButtonElement) {
    disparador.current = boton;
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
      cerrar();
      toast.exito('Visita actualizada.');
    } catch {
      // El error queda en el diálogo de edición.
    }
  }

  function cerrar() {
    if (!dialogo.current?.open) return;
    dialogo.current.close();
    setModo('ver');
    disparador.current?.focus();
  }

  async function confirmarCancelacion() {
    try {
      await cancelar.mutateAsync(visita.id);
      cerrar();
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
    ) : (
      <div className="dt-acciones">
        <Button
          type="button"
          variant="secondary"
          aria-label="Editar"
          title="Editar"
          aria-haspopup="dialog"
          onClick={(e) => abrir('editar', e.currentTarget)}
        >
          <Pencil size={16} aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          aria-label="Cancelar visita"
          title="Cancelar visita"
          aria-haspopup="dialog"
          onClick={(e) => abrir('cancelar', e.currentTarget)}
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
              cerrar();
            }}
          >
            <h2 id={ids('cancelacion-titulo')}>¿Cancelar esta visita?</h2>
            <p id={ids('cancelacion-descripcion')}>El técnico dejará de verla en su agenda.</p>
            {cancelar.isError ? (
              <p className="prog-error" role="alert">{textoDeError(cancelar.error)}</p>
            ) : null}
            <div className="prog-form__acciones">
              <Button type="button" variant="secondary" onClick={cerrar}>
                No, volver
              </Button>
              <Button type="button" disabled={cancelar.isPending} onClick={() => void confirmarCancelacion()}>
                {cancelar.isPending ? 'Cancelando…' : 'Sí, cancelar visita'}
              </Button>
            </div>
          </dialog>,
          document.body,
        ) : null}
        {modo === 'editar' ? createPortal(
          <dialog
            ref={dialogo}
            className="prog-cancelacion prog-dialogo-edicion"
            role="dialog"
            aria-modal="true"
            aria-labelledby={ids('edicion-titulo')}
            aria-describedby={ids('edicion-visita')}
            onCancel={(e) => {
              e.preventDefault();
              if (!actualizar.isPending) confirmarSalida(cerrar, { ambito, mensaje: MENSAJE_CERRAR_VENTANA });
            }}
          >
            <h2 id={ids('edicion-titulo')}>Editar visita</h2>
            <dl id={ids('edicion-visita')} className="prog-edicion__visita">
              <div><dt>Cliente</dt><dd>{visita.clienteRazonSocial}</dd></div>
              <div><dt>Sede</dt><dd>{visita.sedeNombre}</dd></div>
              <div><dt>Servicio</dt><dd>{etiquetaTipoServicio(visita.servicioTipo)}</dd></div>
            </dl>
            <form className="prog-edicion" onSubmit={guardar} noValidate aria-labelledby={ids('edicion-titulo')}>
              <Campo id={ids('fecha')} label="Nueva fecha" error={errores.fecha} obligatorio>
                <CampoFecha
                  {...ariaError(ids('fecha'), errores.fecha)}
                  required
                  valor={edicion.fecha}
                  disabled={actualizar.isPending}
                  onCambiar={(fecha) => setEdicion((p) => ({ ...p, fecha }))}
                />
              </Campo>
              <Campo id={ids('hora')} label="Nueva hora" error={errores.hora} obligatorio>
                <input
                  {...ariaError(ids('hora'), errores.hora)}
                  type="time"
                  required
                  value={edicion.hora}
                  disabled={actualizar.isPending}
                  onChange={(e) => setEdicion((p) => ({ ...p, hora: e.target.value }))}
                />
              </Campo>
              <Campo id={ids('titular')} label="Técnico titular" ancho="completo">
                <select
                  id={ids('titular')}
                  value={edicion.tecnicoTitularId}
                  disabled={actualizar.isPending}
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
              {aviso ? <p className="prog-fila__nota" role="status">{aviso}</p> : null}
              {actualizar.isError ? <p className="prog-error" role="alert">{textoDeError(actualizar.error)}</p> : null}
              <div className="prog-form__acciones">
                <Button type="button" variant="secondary" disabled={actualizar.isPending} onClick={cerrar}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={actualizar.isPending}>
                  {actualizar.isPending ? 'Guardando…' : 'Guardar cambios'}
                </Button>
              </div>
            </form>
          </dialog>,
          document.body,
        ) : null}
      </div>
    );
}
