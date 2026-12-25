import { useState, type FormEvent } from 'react';
import type { TecnicoProgramable } from '@gafer/contracts';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { useSedes } from '../../cliente-expediente/api/use-sedes';
import { etiquetaFrecuencia, etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { useProgramarVisita } from '../api/use-programacion';
import { registroDeVisita, serviciosProgramables, validarVisita, type DatosVisita, type PreseleccionVisita } from '../model/programacion';

const VACIO: Omit<DatosVisita, 'fecha'> = {
  clienteId: '',
  proyectoId: '',
  servicioId: '',
  hora: '',
  tecnicoTitularId: '',
  observaciones: '',
};

type Errores = Partial<Record<keyof DatosVisita, string>>;
const CAMPOS_SERVIDOR: Array<keyof DatosVisita> = ['servicioId', 'fecha', 'hora', 'tecnicoTitularId', 'observaciones'];

/** Errores 400 del servidor llevados a los campos del formulario; lo que no tiene campo queda como mensaje general. */
function erroresDelServidor(error: unknown): { campos: Errores; general: string | null } {
  if (!(error instanceof ErrorApi)) return { campos: {}, general: error ? mensajeDeError(error) : null };
  const campos: Errores = {};
  for (const campo of CAMPOS_SERVIDOR) if (error.campos[campo]) campos[campo] = error.campos[campo];
  if (Object.keys(campos).length > 0) return { campos, general: null };
  return { campos, general: error.tipo === 'validacion' ? error.mensajes.join(' ') : error.message };
}

interface Props {
  hoy: string;
  tecnicos: TecnicoProgramable[];
  cargandoTecnicos: boolean;
  onProgramada: (fecha: string, aviso: string) => void;
  /** Cliente, sede y servicio con los que el formulario abre ya elegidos. */
  preseleccion?: PreseleccionVisita;
}

/** Alta de una visita con clientes, sedes, servicios y técnicos reales del API (GAF-72). */
export function FormularioVisita({ hoy, tecnicos, cargandoTecnicos, onProgramada, preseleccion }: Props) {
  const clientes = useClientes();
  const [datos, setDatos] = useState<DatosVisita>(() => ({
    ...VACIO,
    ...(preseleccion
      ? { clienteId: preseleccion.clienteId, proyectoId: preseleccion.proyectoId, servicioId: preseleccion.servicioId ?? '' }
      : {}),
    fecha: hoy,
  }));
  const [intentado, setIntentado] = useState(false);
  const sedes = useSedes(datos.clienteId === '' ? null : datos.clienteId);
  const programar = useProgramarVisita();

  const clientesActivos = (clientes.data ?? []).filter((c) => c.estado === 'ACTIVO');
  const sedesActivas = (sedes.data ?? []).filter((s) => s.estado === 'ACTIVO');
  const sede = sedesActivas.find((s) => s.id === datos.proyectoId);
  const servicios = sede ? serviciosProgramables(sede.servicios) : [];
  const servidor = erroresDelServidor(programar.error);
  const errores: Errores = { ...(intentado ? validarVisita(datos, hoy) : {}), ...servidor.campos };

  function set<K extends keyof DatosVisita>(campo: K, valor: DatosVisita[K]) {
    setDatos((prev) => ({ ...prev, [campo]: valor }));
    programar.reset();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    programar.reset();
    if (Object.keys(validarVisita(datos, hoy)).length > 0) return;
    programar.mutate(registroDeVisita(datos), {
      onSuccess: (visita) => {
        onProgramada(visita.fecha, `Visita programada: ${visita.clienteCodigoCorto} · ${visita.sedeNombre}, ${visita.fecha} a las ${visita.hora}.`);
        setDatos({ ...VACIO, fecha: datos.fecha });
        setIntentado(false);
      },
    });
  }

  if (clientes.isError) {
    return <EstadoError mensaje={mensajeDeError(clientes.error)} onReintentar={() => void clientes.refetch()} />;
  }

  return (
    <form className="prog-form" onSubmit={enviar} noValidate>
      <Bloque titulo="Programar visita">
        <Campo id="prog-cliente" label="Cliente" ancho="completo">
          <select
            id="prog-cliente"
            value={datos.clienteId}
            disabled={clientes.isPending}
            onChange={(e) => {
              setDatos((prev) => ({ ...prev, clienteId: e.target.value, proyectoId: '', servicioId: '' }));
              programar.reset();
            }}
          >
            <option value="">{clientes.isPending ? 'Cargando clientes…' : 'Seleccione el cliente…'}</option>
            {clientesActivos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.codigoCorto} · {c.razonSocial}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="prog-sede" label="Sede" error={errores.proyectoId} ancho="completo">
          <select
            {...ariaError('prog-sede', errores.proyectoId)}
            value={datos.proyectoId}
            disabled={datos.clienteId === '' || sedes.isPending}
            onChange={(e) => {
              setDatos((prev) => ({ ...prev, proyectoId: e.target.value, servicioId: '' }));
              programar.reset();
            }}
          >
            <option value="">
              {datos.clienteId !== '' && sedes.isPending
                ? 'Cargando sedes…'
                : datos.clienteId !== '' && sedesActivas.length === 0 && !sedes.isError
                  ? 'Este cliente no tiene sedes activas'
                  : 'Seleccione la sede…'}
            </option>
            {sedesActivas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </Campo>
        {sedes.isError ? <EstadoError mensaje={mensajeDeError(sedes.error)} onReintentar={() => void sedes.refetch()} /> : null}
        <Campo id="prog-servicio" label="Servicio" error={errores.servicioId} ancho="completo">
          <select
            {...ariaError('prog-servicio', errores.servicioId)}
            value={datos.servicioId}
            onChange={(e) => set('servicioId', e.target.value)}
            disabled={!sede}
          >
            <option value="">{sede && servicios.length === 0 ? 'Esta sede no tiene servicios que admitan visitas' : 'Seleccione el servicio…'}</option>
            {servicios.map((s) => (
              <option key={s.id} value={s.id}>
                {etiquetaTipoServicio(s.tipoServicio)} · {etiquetaFrecuencia(s.frecuencia)}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="prog-fecha" label="Fecha" error={errores.fecha}>
          <input {...ariaError('prog-fecha', errores.fecha)} type="date" min={hoy} value={datos.fecha} onChange={(e) => set('fecha', e.target.value)} />
        </Campo>
        <Campo id="prog-hora" label="Hora" error={errores.hora}>
          <input {...ariaError('prog-hora', errores.hora)} type="time" value={datos.hora} onChange={(e) => set('hora', e.target.value)} />
        </Campo>
        <Campo
          id="prog-tecnico"
          label="Técnico titular (opcional)"
          error={errores.tecnicoTitularId}
          ayuda="Con titular, solo pueden atender la visita el titular o un técnico que ya participa en la inspección. Sin titular, puede atenderla cualquier técnico activo."
          ancho="completo"
        >
          <select
            {...ariaError('prog-tecnico', errores.tecnicoTitularId)}
            value={datos.tecnicoTitularId}
            disabled={cargandoTecnicos}
            onChange={(e) => set('tecnicoTitularId', e.target.value)}
          >
            <option value="">{cargandoTecnicos ? 'Cargando técnicos…' : 'Sin titular'}</option>
            {tecnicos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombreCompleto}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="prog-observaciones" label="Observaciones previas (opcional)" error={errores.observaciones} ancho="completo">
          <textarea
            {...ariaError('prog-observaciones', errores.observaciones)}
            value={datos.observaciones}
            maxLength={1000}
            onChange={(e) => set('observaciones', e.target.value)}
            placeholder="Coordinar ingreso con vigilancia; traer EPP para altura."
          />
        </Campo>
      </Bloque>
      {servidor.general ? (
        <p className="prog-error" role="alert">
          {servidor.general}
        </p>
      ) : null}
      <div className="prog-form__acciones">
        <Button type="submit" variant="primary" disabled={programar.isPending}>
          {programar.isPending ? 'Programando…' : 'Programar visita'}
        </Button>
      </div>
    </form>
  );
}
