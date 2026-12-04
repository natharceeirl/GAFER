import { useState, type FormEvent } from 'react';
import type { ColorAura, TecnicoProgramable } from '@gafer/contracts';
import { Badge } from '../../../shared/ui/atoms/Badge';
import { Button } from '../../../shared/ui/atoms/Button';
import { Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { cambiosDeVisita, validarEdicion, type DatosEdicion, type EstadoCampo, type VisitaProgramacion } from '../model/programacion';
import { useActualizarVisita, useCancelarVisita } from '../api/use-programacion';

const ESTADO: Record<EstadoCampo, { etiqueta: string; color: ColorAura }> = {
  PENDIENTE: { etiqueta: 'Pendiente', color: 'SIN_COLOR' },
  EN_CURSO: { etiqueta: 'En curso', color: 'AMARILLO' },
  EN_REVISION: { etiqueta: 'En revisión', color: 'VERDE' },
};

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
export function FilaVisita({ visita, tecnicos, hoy }: Props) {
  const [modo, setModo] = useState<Modo>('ver');
  const [edicion, setEdicion] = useState<DatosEdicion>({ fecha: visita.fecha, hora: visita.hora, tecnicoTitularId: visita.tecnicoTitularId ?? '' });
  const [intentado, setIntentado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const actualizar = useActualizarVisita();
  const cancelar = useCancelarVisita();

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
    cancelar.reset();
  }

  function guardar(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(validarEdicion(edicion, visita, hoy)).length > 0) return;
    const cambios = cambiosDeVisita(visita, edicion);
    if (!cambios) {
      setAviso('No hay cambios para guardar.');
      return;
    }
    actualizar.mutate({ id: visita.id, cambios }, { onSuccess: () => setModo('ver') });
  }

  const ids = (campo: string) => `prog-${campo}-${visita.id}`;
  // GAF-114: la creó el servidor porque un técnico atendió la sede sin visita programada; ya está ejecutada.
  const atencionEnSede = visita.origen === 'ATENCION_EN_SEDE';

  return (
    <>
      <div className="prog-fila">
        <span className="prog-fila__hora">{visita.hora}</span>
        <span className="prog-fila__donde">
          {visita.clienteCodigoCorto} <span>· {visita.sedeNombre}</span>
        </span>
        <span className="prog-fila__servicio">{etiquetaTipoServicio(visita.servicioTipo)}</span>
        <Badge color={ESTADO[visita.estadoCampo].color}>{ESTADO[visita.estadoCampo].etiqueta}</Badge>
        <span className="prog-fila__tecnico">
          {visita.tecnicoTitularNombre ?? 'Sin titular · cualquier técnico'}
          {atencionEnSede ? <span className="prog-fila__origen">Atención sin programar</span> : null}
        </span>
      </div>
      {visita.observaciones ? <p className="prog-fila__obs">{visita.observaciones}</p> : null}

      {atencionEnSede ? (
        <p className="prog-fila__nota">Atención ya realizada en la sede, sin visita programada: no se puede cambiar</p>
      ) : !visita.editable ? (
        <p className="prog-fila__nota">Con inspección iniciada: no se puede cambiar</p>
      ) : modo === 'ver' ? (
        <div className="prog-fila__acciones">
          <Button type="button" variant="secondary" onClick={() => abrir('editar')}>
            Editar
          </Button>
          <Button type="button" variant="secondary" onClick={() => abrir('cancelar')}>
            Cancelar visita
          </Button>
        </div>
      ) : modo === 'editar' ? (
        <form className="prog-edicion" onSubmit={guardar} noValidate aria-label={`Editar visita de las ${visita.hora}`}>
          <Campo id={ids('fecha')} label="Nueva fecha" error={errores.fecha}>
            <input
              {...ariaError(ids('fecha'), errores.fecha)}
              type="date"
              value={edicion.fecha}
              onChange={(e) => setEdicion((p) => ({ ...p, fecha: e.target.value }))}
            />
          </Campo>
          <Campo id={ids('hora')} label="Nueva hora" error={errores.hora}>
            <input
              {...ariaError(ids('hora'), errores.hora)}
              type="time"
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
      ) : (
        <div className="prog-edicion" role="group" aria-label={`Cancelar visita de las ${visita.hora}`}>
          <p className="prog-fila__nota">¿Cancelar esta visita? El técnico dejará de verla en su agenda.</p>
          {cancelar.isError ? (
            <p className="prog-error" role="alert">
              {textoDeError(cancelar.error)}
            </p>
          ) : null}
          <div className="prog-fila__acciones">
            <Button type="button" disabled={cancelar.isPending} onClick={() => cancelar.mutate(visita.id)}>
              {cancelar.isPending ? 'Cancelando…' : 'Sí, cancelar visita'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setModo('ver')}>
              No, volver
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
