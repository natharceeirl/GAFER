import { useState, type FormEvent } from 'react';
import type { TecnicoProgramable } from '@gafer/contracts';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { useSedes } from '../../cliente-expediente/api/use-sedes';
import { etiquetaFrecuencia, etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { useProgramarVisita, useProgramarVisitasPorFrecuencia } from '../api/use-programacion';
import { etiquetaDia, fechasPorFrecuencia } from '../model/calendario';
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
  fecha: string;
  onCambiarFecha: (fecha: string) => void;
  tecnicos: TecnicoProgramable[];
  cargandoTecnicos: boolean;
  onProgramada: (fecha: string, aviso: string) => void;
  /** Cliente, sede y servicio con los que el formulario abre ya elegidos. */
  preseleccion?: PreseleccionVisita;
}

/** Alta de una visita con clientes, sedes, servicios y técnicos reales del API (GAF-72). */
export function FormularioVisita({ hoy, fecha, onCambiarFecha, tecnicos, cargandoTecnicos, onProgramada, preseleccion }: Props) {
  const clientes = useClientes();
  const [campos, setCampos] = useState(() => ({
    ...VACIO,
    ...(preseleccion
      ? { clienteId: preseleccion.clienteId, proyectoId: preseleccion.proyectoId, servicioId: preseleccion.servicioId ?? '' }
      : {}),
  }));
  const datos = { ...campos, fecha };
  const [intentado, setIntentado] = useState(false);
  const [porFrecuencia, setPorFrecuencia] = useState(false);
  const [excluidas, setExcluidas] = useState<string[]>([]);
  const [programadasPorServicio, setProgramadasPorServicio] = useState<Record<string, string[]>>({});
  const [fallidas, setFallidas] = useState<Record<string, string>>({});
  const sedes = useSedes(datos.clienteId === '' ? null : datos.clienteId);
  const programar = useProgramarVisita();
  const programarLote = useProgramarVisitasPorFrecuencia();
  const guardando = programar.isPending || programarLote.isPending;

  const clientesActivos = (clientes.data ?? []).filter((c) => c.estado === 'ACTIVO');
  const sedesActivas = (sedes.data ?? []).filter((s) => s.estado === 'ACTIVO');
  const sede = sedesActivas.find((s) => s.id === datos.proyectoId);
  const servicios = sede ? serviciosProgramables(sede.servicios) : [];
  const servicio = servicios.find((s) => s.id === datos.servicioId);
  const fechas = porFrecuencia && servicio && fecha >= hoy ? fechasPorFrecuencia(fecha, servicio.frecuencia) : [];
  const programadas = programadasPorServicio[datos.servicioId] ?? [];
  const seleccionadas = fechas.filter((dia) => !excluidas.includes(dia) && !programadas.includes(dia));
  const servidor = erroresDelServidor(programar.error);
  const errores: Errores = { ...(intentado ? validarVisita(datos, hoy) : {}), ...servidor.campos };

  function set<K extends keyof typeof VACIO>(campo: K, valor: (typeof VACIO)[K]) {
    setCampos((prev) => ({ ...prev, [campo]: valor }));
    programar.reset();
  }

  function reiniciarVistaPrevia() {
    setExcluidas([]);
    setFallidas({});
  }

  function limpiar() {
    setCampos(VACIO);
    onCambiarFecha(hoy);
    reiniciarVistaPrevia();
    setProgramadasPorServicio({});
    setIntentado(false);
    programar.reset();
  }

  function enviarLote() {
    if (seleccionadas.length === 0) return;
    programarLote.mutate(seleccionadas.map((dia) => registroDeVisita({ ...datos, fecha: dia, observaciones: '' })), {
      onSuccess: (resultado) => {
        const total = resultado.programadas.length;
        if (total > 0) {
          setProgramadasPorServicio((prev) => ({
            ...prev,
            [datos.servicioId]: [...(prev[datos.servicioId] ?? []), ...resultado.programadas],
          }));
          toast.exito(total === 1 ? '1 visita programada.' : `${total} visitas programadas.`);
        }
        setFallidas(Object.fromEntries(resultado.fallidas.map(({ fecha: dia, error }) => [
          dia, error instanceof ErrorApi ? error.mensajes.join(' ') : mensajeDeError(error),
        ])));
        const pendientes = resultado.fallidas.length;
        if (pendientes > 0) {
          toast.error(pendientes === 1 ? 'No se pudo programar 1 visita. Revisa la fecha marcada.' : `No se pudieron programar ${pendientes} visitas. Revisa las fechas marcadas.`);
        }
      },
    });
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setIntentado(true);
    programar.reset();
    if (Object.keys(validarVisita(datos, hoy)).length > 0) return;
    if (porFrecuencia) {
      enviarLote();
      return;
    }
    programar.mutate(registroDeVisita(datos), {
      onSuccess: (visita) => {
        const mensaje = `Visita programada: ${visita.clienteCodigoCorto} · ${visita.sedeNombre}, ${visita.fecha} a las ${visita.hora}.`;
        toast.exito(mensaje);
        onProgramada(visita.fecha, mensaje);
        setCampos((prev) => ({ ...prev, hora: '', observaciones: '' }));
        setIntentado(false);
      },
      onError: (error) => {
        const { campos, general } = erroresDelServidor(error);
        toast.error(general ?? Object.values(campos).join(' '));
      },
    });
  }

  if (clientes.isError) {
    return <EstadoError mensaje={mensajeDeError(clientes.error)} onReintentar={() => void clientes.refetch()} />;
  }

  return (
    <form className="prog-form" onSubmit={enviar} noValidate>
      <Button
        type="button"
        variant="secondary"
        disabled={guardando}
        aria-expanded={porFrecuencia}
        aria-controls="prog-frecuencia"
        onClick={() => {
          setPorFrecuencia(!porFrecuencia);
          setIntentado(false);
          programar.reset();
        }}
      >
        Programar mes por frecuencia
      </Button>
      <Bloque titulo={porFrecuencia ? 'Programación por frecuencia' : 'Programar visita'}>
        <Campo id="prog-cliente" label="Cliente" ancho="completo" obligatorio>
          <Combobox
            id="prog-cliente"
            valor={datos.clienteId}
            opciones={clientesActivos.map((c) => ({ valor: c.id, etiqueta: `${c.codigoCorto} · ${c.razonSocial}` }))}
            disabled={guardando || clientes.isPending}
            ariaLabel="Cliente"
            placeholder={clientes.isPending ? 'Cargando clientes…' : 'Seleccione el cliente…'}
            onChange={(clienteId) => {
              if (clienteId === datos.clienteId) return;
              setCampos((prev) => ({ ...prev, clienteId, proyectoId: '', servicioId: '' }));
              reiniciarVistaPrevia();
              programar.reset();
            }}
          />
        </Campo>
        <Campo id="prog-sede" label="Sede" error={errores.proyectoId} ancho="completo" obligatorio>
          <Combobox
            id="prog-sede"
            valor={datos.proyectoId}
            opciones={sedesActivas.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
            disabled={guardando || datos.clienteId === '' || sedes.isPending}
            ariaLabel="Sede"
            ariaInvalid={Boolean(errores.proyectoId) || undefined}
            placeholder={datos.clienteId && sedes.isPending ? 'Cargando sedes…' : 'Seleccione la sede…'}
            mensajeVacio={sedesActivas.length === 0 && !sedes.isError ? 'Este cliente no tiene sedes activas' : 'No hay sedes que coincidan.'}
            onChange={(proyectoId) => {
              if (proyectoId === datos.proyectoId) return;
              setCampos((prev) => ({ ...prev, proyectoId, servicioId: '' }));
              reiniciarVistaPrevia();
              programar.reset();
            }}
          />
        </Campo>
        {sedes.isError ? <EstadoError mensaje={mensajeDeError(sedes.error)} onReintentar={() => void sedes.refetch()} /> : null}
        <Campo id="prog-servicio" label="Servicio" error={errores.servicioId} ancho="completo" obligatorio>
          <select
            {...ariaError('prog-servicio', errores.servicioId)}
            value={datos.servicioId}
            onChange={(e) => {
              set('servicioId', e.target.value);
              reiniciarVistaPrevia();
            }}
            disabled={guardando || !sede}
            required
          >
            <option value="">{sede && servicios.length === 0 ? 'Esta sede no tiene servicios que admitan visitas' : 'Seleccione el servicio…'}</option>
            {servicios.map((s) => (
              <option key={s.id} value={s.id}>
                {etiquetaTipoServicio(s.tipoServicio)} · {etiquetaFrecuencia(s.frecuencia)}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="prog-fecha" label={porFrecuencia ? 'Fecha de inicio' : 'Fecha'} error={errores.fecha} obligatorio>
          <input
            {...ariaError('prog-fecha', errores.fecha)}
            type="date"
            min={hoy}
            value={fecha}
            disabled={guardando}
            onChange={(e) => {
              onCambiarFecha(e.target.value);
              reiniciarVistaPrevia();
              programar.reset();
            }}
            required
          />
        </Campo>
        <Campo id="prog-hora" label="Hora" error={errores.hora} obligatorio>
          <input {...ariaError('prog-hora', errores.hora)} type="time" value={datos.hora} disabled={guardando} onChange={(e) => set('hora', e.target.value)} required />
        </Campo>
        <Campo
          id="prog-tecnico"
          label="Técnico titular (opcional)"
          error={errores.tecnicoTitularId}
          ayuda="Con titular, solo pueden atender la visita el titular o un técnico que ya participa en la inspección. Sin titular, puede atenderla cualquier técnico activo."
          ancho="completo"
        >
          <Combobox
            id="prog-tecnico"
            valor={datos.tecnicoTitularId}
            opciones={tecnicos.map((t) => ({ valor: t.id, etiqueta: t.nombreCompleto }))}
            disabled={guardando || cargandoTecnicos}
            ariaLabel="Técnico titular (opcional)"
            ariaInvalid={Boolean(errores.tecnicoTitularId) || undefined}
            placeholder={cargandoTecnicos ? 'Cargando técnicos…' : 'Sin titular'}
            onChange={(tecnicoId) => set('tecnicoTitularId', tecnicoId)}
          />
        </Campo>
        <div id="prog-frecuencia" className="ff-campo--completo" hidden={!porFrecuencia}>
          {porFrecuencia ? (
            <fieldset className="prog-frecuencia">
              <legend>Fechas previstas</legend>
              {fechas.length ? (
                <>
                  <p className="prog-frecuencia__nota" aria-live="polite">{seleccionadas.length} de {fechas.length} fechas por confirmar</p>
                  <ul className="prog-frecuencia__fechas">
                    {fechas.map((dia) => {
                      const hecha = programadas.includes(dia);
                      return (
                        <li key={dia}>
                          <label className="prog-frecuencia__fecha">
                            <input
                              type="checkbox"
                              value={dia}
                              checked={hecha || !excluidas.includes(dia)}
                              disabled={guardando || hecha}
                              aria-describedby={fallidas[dia] ? `prog-fallo-${dia}` : undefined}
                              onChange={(e) => {
                                const incluir = e.target.checked;
                                setExcluidas((prev) => incluir ? prev.filter((f) => f !== dia) : [...prev, dia]);
                              }}
                            />
                            <span>{etiquetaDia(dia)}{hecha ? <small>Programada</small> : null}</span>
                          </label>
                          {fallidas[dia] ? <small id={`prog-fallo-${dia}`} className="prog-frecuencia__fallo">{fallidas[dia]}</small> : null}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <p className="prog-frecuencia__nota">Elige un servicio y una fecha de inicio para ver las visitas hasta fin de mes.</p>
              )}
            </fieldset>
          ) : null}
        </div>
        {!porFrecuencia ? (
          <Campo id="prog-observaciones" label="Observaciones previas (opcional)" error={errores.observaciones} ancho="completo">
            <textarea
              {...ariaError('prog-observaciones', errores.observaciones)}
              value={datos.observaciones}
              disabled={guardando}
              maxLength={1000}
              onChange={(e) => set('observaciones', e.target.value)}
              placeholder="Coordinar ingreso con vigilancia; traer EPP para altura."
            />
          </Campo>
        ) : null}
      </Bloque>
      {servidor.general ? (
        <p className="prog-error" role="alert">
          {servidor.general}
        </p>
      ) : null}
      <div className="prog-form__acciones">
        <Button type="button" variant="secondary" disabled={guardando} onClick={limpiar}>Limpiar formulario</Button>
        <Button type="submit" variant="primary" disabled={guardando || (porFrecuencia && seleccionadas.length === 0)}>
          {guardando ? 'Programando…' : porFrecuencia ? 'Confirmar visitas' : 'Programar visita'}
        </Button>
      </div>
    </form>
  );
}
