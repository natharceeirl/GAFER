import { useState, type FormEvent } from 'react';
import type { TecnicoProgramable, VisitaProgramacion } from '@gafer/contracts';
import { fechaCorta } from '../../../shared/lib/fecha';
import { Bloque, Campo, ariaError } from '../../../shared/ui/molecules/FormFields';
import { Combobox } from '../../../shared/ui/molecules/Combobox';
import { Button } from '../../../shared/ui/atoms/Button';
import { ErrorApi, mensajeDeError } from '../../../shared/api/errores';
import { toast } from '../../../shared/lib/toast';
import { EstadoError } from '../../cliente-expediente/components/EstadoConsulta';
import { useClientes } from '../../cliente-expediente/api/use-clientes';
import { useSedes } from '../../cliente-expediente/api/use-sedes';
import { etiquetaFrecuencia, etiquetaTipoServicio } from '../../cliente-expediente/model/catalogos-servicio';
import { useProgramarVisita, useProgramarVisitasPorFrecuencia, useVisitasDelDia, useVisitasDelServicio } from '../api/use-programacion';
import { esFechaValida, etiquetaDiaCorta, explicacionFrecuencia, fechasPorFrecuencia, hastaPredeterminado, limiteProgramacion, MAXIMO_FECHAS } from '../model/calendario';
import { fechasYaProgramadas, registroDeVisita, serviciosProgramables, validarVisita, type DatosVisita, type PreseleccionVisita } from '../model/programacion';
import { CampoFecha } from '../../../shared/ui/molecules/CampoFecha';
import { useCambiosSinGuardar } from '../../../shared/lib/cambios-sin-guardar';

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
const VISITA_DUPLICADA = 'Ya existe una visita para este servicio en la fecha y hora elegidas.';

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

/** Alta de visitas con clientes, sedes, servicios y técnicos reales del API (GAF-72). */
export function FormularioVisita({ hoy, fecha, onCambiarFecha, tecnicos, cargandoTecnicos, onProgramada, preseleccion }: Props) {
  const clientes = useClientes();
  const [campos, setCampos] = useState(() => ({
    ...VACIO,
    ...(preseleccion
      ? { clienteId: preseleccion.clienteId, proyectoId: preseleccion.proyectoId, servicioId: preseleccion.servicioId ?? '' }
      : {}),
  }));
  const [serviciosElegidos, setServiciosElegidos] = useState<string[] | null>(
    () => preseleccion?.servicioId ? [preseleccion.servicioId] : null,
  );
  const [intentado, setIntentado] = useState(false);
  const [porFrecuencia, setPorFrecuencia] = useState(false);
  /** «Programar hasta» elegido a mano; null mientras rige la fecha propuesta. */
  const [hastaElegido, setHastaElegido] = useState<string | null>(null);
  const [excluidas, setExcluidas] = useState<string[]>([]);
  // La fecha no cuenta: elegir un día del calendario también la cambia.
  const marcarGuardado = useCambiosSinGuardar([campos, serviciosElegidos, hastaElegido, excluidas]);
  const [fallidas, setFallidas] = useState<Record<string, string>>({});
  const [errorLocal, setErrorLocal] = useState<{ fecha: string; mensaje: string } | null>(null);
  const [faseEnvio, setFaseEnvio] = useState<'verificando' | 'programando' | null>(null);
  const sedes = useSedes(campos.clienteId === '' ? null : campos.clienteId);
  const programar = useProgramarVisita();
  const programarLote = useProgramarVisitasPorFrecuencia();
  const guardando = faseEnvio !== null || programar.isPending || programarLote.isPending;

  const clientesActivos = (clientes.data ?? []).filter((c) => c.estado === 'ACTIVO');
  const sedesActivas = (sedes.data ?? []).filter((s) => s.estado === 'ACTIVO');
  const sede = sedesActivas.find((s) => s.id === campos.proyectoId);
  const servicios = (sede ? serviciosProgramables(sede.servicios) : []).map((s) => ({
    ...s,
    etiqueta: `${etiquetaTipoServicio(s.tipoServicio)} · ${etiquetaFrecuencia(s.frecuencia)}`,
  }));
  const servicio = servicios.find((s) => s.id === campos.servicioId);
  // Una selección vacía explícita se conserva aunque la sede tenga un solo servicio.
  const serviciosSeleccionados = servicios.length === 1 && serviciosElegidos?.length !== 0
    ? servicios
    : servicios.filter((s) => serviciosElegidos?.includes(s.id));
  const todosSeleccionados = serviciosSeleccionados.length === servicios.length;
  const servicioPrincipal = porFrecuencia ? servicio : serviciosSeleccionados[0];
  const datos = { ...campos, fecha, servicioId: servicioPrincipal?.id ?? '' };
  const fechaValida = esFechaValida(fecha);
  const inicioListo = porFrecuencia && fechaValida && fecha >= hoy;
  const limite = inicioListo ? limiteProgramacion(fecha) : '';
  const esPuntual = servicio?.frecuencia === 'PUNTUAL';
  const hasta = inicioListo && servicio && !esPuntual ? hastaElegido ?? hastaPredeterminado(fecha, servicio.frecuencia) : fecha;
  const errorHasta = inicioListo && servicio && !esPuntual && (!esFechaValida(hasta) || hasta < fecha || hasta > limite)
    ? `Elija una fecha entre el ${etiquetaDiaCorta(fecha)} y el ${etiquetaDiaCorta(limite)} (máximo 12 meses).`
    : undefined;
  const { fechas, siguiente, recortada } = inicioListo && servicio && !errorHasta
    ? fechasPorFrecuencia(fecha, servicio.frecuencia, hasta)
    : { fechas: [] as string[], siguiente: null, recortada: false };
  const visitasDia = useVisitasDelDia(fecha, !porFrecuencia && fechaValida && fecha >= hoy && datos.servicioId !== '');
  const visitasRango = useVisitasDelServicio(datos.servicioId, fecha, fechas.at(-1) ?? fecha, fechas.length > 0);
  const visitas = porFrecuencia ? visitasRango : visitasDia;
  const programadas = fechasYaProgramadas(visitasRango.data ?? [], datos);
  const incluidas = fechas.filter((dia) => !excluidas.includes(dia));
  const seleccionadas = incluidas.filter((dia) => !programadas.has(dia));
  const omitidas = incluidas.length - seleccionadas.length;
  const servidor = erroresDelServidor(programar.error);
  const validacion = validarVisita(datos, hoy);
  if (!porFrecuencia && validacion.servicioId) validacion.servicioId = 'Seleccione al menos un servicio.';
  const errores: Errores = { ...(intentado ? validacion : {}), ...servidor.campos };
  const mensajeGeneral = errorLocal?.fecha === fecha ? errorLocal.mensaje : servidor.general;

  function set<K extends keyof typeof VACIO>(campo: K, valor: (typeof VACIO)[K]) {
    setCampos((prev) => ({ ...prev, [campo]: valor }));
    setErrorLocal(null);
    programar.reset();
  }

  function reiniciarVistaPrevia() {
    setExcluidas([]);
    setFallidas({});
    setErrorLocal(null);
  }

  /** Una fecha de inicio nueva conserva «Programar hasta» solo si sigue dentro de lo permitido. */
  function cambiarFecha(valor: string) {
    onCambiarFecha(valor);
    if (hastaElegido && !(esFechaValida(valor) && hastaElegido >= valor && hastaElegido <= limiteProgramacion(valor))) setHastaElegido(null);
    reiniciarVistaPrevia();
    programar.reset();
  }

  function limpiar() {
    marcarGuardado();
    setCampos(VACIO);
    setHastaElegido(null);
    setServiciosElegidos(null);
    onCambiarFecha(hoy);
    reiniciarVistaPrevia();
    setIntentado(false);
    programar.reset();
  }

  function elegirServicios(ids: string[]) {
    setServiciosElegidos(ids);
    setErrorLocal(null);
    programar.reset();
  }

  function enviarLote(dias: string[]) {
    if (dias.length === 0) return;
    programarLote.mutate(dias.map((dia) => registroDeVisita({ ...datos, fecha: dia, observaciones: '' })), {
      onSuccess: (resultado) => {
        const total = resultado.programadas.length;
        if (total > 0) {
          toast.exito(total === 1 ? '1 visita programada.' : `${total} visitas programadas.`);
        }
        setFallidas(Object.fromEntries(resultado.fallidas.map(({ fecha: dia, error }) => [
          dia, error instanceof ErrorApi ? error.mensajes.join(' ') : mensajeDeError(error),
        ])));
        const pendientes = resultado.fallidas.length;
        if (pendientes === 0) marcarGuardado();
        else {
          toast.error(pendientes === 1 ? 'No se pudo programar 1 visita. Revise la fecha marcada.' : `No se pudieron programar ${pendientes} visitas. Revise las fechas marcadas.`);
        }
      },
    });
  }

  async function enviarServicios(existentes: VisitaProgramacion[]) {
    const nuevas = serviciosSeleccionados.filter(({ id }) =>
      !fechasYaProgramadas(existentes, { servicioId: id, hora: datos.hora }).has(fecha),
    );
    const duplicadas = serviciosSeleccionados.length - nuevas.length;
    if (nuevas.length === 0) {
      const mensaje = duplicadas === 1 ? VISITA_DUPLICADA : 'Ya existen visitas para todos los servicios seleccionados en la fecha y hora elegidas.';
      setErrorLocal({ fecha, mensaje });
      return;
    }

    setFaseEnvio('programando');
    let total = 0;
    let ultimaVisita: VisitaProgramacion | undefined;
    const fallos: string[] = [];
    for (const { id, etiqueta } of nuevas) {
      try {
        ultimaVisita = await programar.mutateAsync(registroDeVisita({ ...datos, servicioId: id }));
        total += 1;
      } catch (error) {
        const { campos, general } = erroresDelServidor(error);
        const detalle = general ?? Object.values(campos).join(' ');
        // Con un solo servicio, el error queda en el formulario (junto al campo o en el resumen).
        if (serviciosSeleccionados.length === 1) return;
        fallos.push(`${etiqueta}. ${detalle}`);
      }
    }

    if (ultimaVisita) {
      const resumen = total === 1 ? '1 visita programada' : `${total} visitas programadas`;
      const omision = duplicadas === 1 ? ' (1 duplicada omitida)' : ` (${duplicadas} duplicadas omitidas)`;
      const mensaje = serviciosSeleccionados.length === 1
        ? `Visita programada: ${ultimaVisita.clienteCodigoCorto} · ${ultimaVisita.sedeNombre}, ${fechaCorta(ultimaVisita.fecha)} a las ${ultimaVisita.hora}.`
        : `${resumen}${duplicadas ? omision : ''}.`;
      toast.exito(mensaje);
      onProgramada(ultimaVisita.fecha, mensaje);
    }
    if (fallos.length > 0) {
      programar.reset();
      const mensaje = `No se pudieron programar estos servicios. ${fallos.join(' ')}`;
      setErrorLocal({ fecha, mensaje });
      return;
    }
    marcarGuardado();
    setCampos((prev) => ({ ...prev, hora: '', observaciones: '' }));
    setIntentado(false);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setIntentado(true);
    setErrorLocal(null);
    programar.reset();
    if (Object.keys(validacion).length > 0) return;
    if (porFrecuencia && incluidas.length === 0) return;

    try {
      let existentes = visitas.data ?? [];
      if (!visitas.isSuccess || visitas.isFetching) {
        setFaseEnvio('verificando');
        const resultado = await visitas.refetch();
        if (!resultado.isSuccess) {
          setErrorLocal({ fecha, mensaje: 'No se pudieron verificar las visitas existentes. Intente programar de nuevo.' });
          return;
        }
        existentes = resultado.data;
      }
      if (porFrecuencia) {
        const ocupadas = fechasYaProgramadas(existentes, datos);
        enviarLote(incluidas.filter((dia) => !ocupadas.has(dia)));
      } else {
        await enviarServicios(existentes);
      }
    } finally {
      setFaseEnvio(null);
    }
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
          if (!porFrecuencia && !servicio && serviciosSeleccionados.length === 1) {
            setCampos((prev) => ({ ...prev, servicioId: serviciosSeleccionados[0].id }));
          }
          setPorFrecuencia(!porFrecuencia);
          setIntentado(false);
          setErrorLocal(null);
          programar.reset();
        }}
      >
        Programar por frecuencia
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
              setServiciosElegidos(null);
              setHastaElegido(null);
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
              setServiciosElegidos(null);
              setHastaElegido(null);
              reiniciarVistaPrevia();
              programar.reset();
            }}
          />
        </Campo>
        {sedes.isError ? <EstadoError mensaje={mensajeDeError(sedes.error)} onReintentar={() => void sedes.refetch()} /> : null}
        {porFrecuencia ? (
          <Campo id="prog-servicio" label="Servicio" error={errores.servicioId} ancho="completo" obligatorio>
            <select
              {...ariaError('prog-servicio', errores.servicioId)}
              value={datos.servicioId}
              onChange={(e) => {
                set('servicioId', e.target.value);
                setHastaElegido(null);
                reiniciarVistaPrevia();
              }}
              disabled={guardando || !sede}
              required
            >
              <option value="">{sede && servicios.length === 0 ? 'Esta sede no tiene servicios que admitan visitas' : 'Seleccione el servicio…'}</option>
              {servicios.map((s) => <option key={s.id} value={s.id}>{s.etiqueta}</option>)}
            </select>
          </Campo>
        ) : (
          <div className={`ff-campo ff-campo--completo${errores.servicioId ? ' ff-campo--error' : ''}`}>
            <div className="prog-servicios__cabecera">
              <span className="ff-campo__label">Servicios</span>
              {servicios.length > 1 ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="prog-servicios__alternar"
                  aria-controls="prog-servicios"
                  disabled={guardando}
                  onClick={() => elegirServicios(todosSeleccionados ? [] : servicios.map((s) => s.id))}
                >
                  {todosSeleccionados ? 'Limpiar' : 'Seleccionar todos'}
                </Button>
              ) : null}
            </div>
            {servicios.length > 0 ? (
              <div className="ff-checks" role="group" aria-label="Servicios a programar" {...ariaError('prog-servicios', errores.servicioId)}>
                {servicios.map((s) => (
                  <label key={s.id} className="ff-check">
                    <input
                      type="checkbox"
                      name="servicios"
                      value={s.id}
                      checked={serviciosSeleccionados.some(({ id }) => id === s.id)}
                      disabled={guardando}
                      onChange={(e) => {
                        const ids = serviciosSeleccionados.map(({ id }) => id);
                        elegirServicios(e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id));
                      }}
                    />
                    <span className="ff-check__nombre">{s.etiqueta}</span>
                  </label>
                ))}
              </div>
            ) : (
              <span className="ff-campo__ayuda">{sede ? 'Esta sede no tiene servicios que admitan visitas' : 'Seleccione una sede para ver sus servicios.'}</span>
            )}
            {errores.servicioId ? <span className="ff-campo__error" id="prog-servicios-error" role="alert">{errores.servicioId}</span> : null}
          </div>
        )}
        <Campo id="prog-fecha" label={porFrecuencia ? 'Fecha de inicio' : 'Fecha'} error={errores.fecha} obligatorio>
          <CampoFecha
            {...ariaError('prog-fecha', errores.fecha)}
            min={hoy}
            valor={fecha}
            disabled={guardando}
            onCambiar={cambiarFecha}
            required
          />
        </Campo>
        {porFrecuencia && !esPuntual ? (
          <Campo id="prog-hasta" label="Programar hasta" error={errorHasta} obligatorio>
            <CampoFecha
              {...ariaError('prog-hasta', errorHasta)}
              min={inicioListo ? fecha : hoy}
              max={limite || undefined}
              atajos={[]}
              valor={inicioListo && servicio ? hasta : ''}
              disabled={guardando || !servicio || !inicioListo}
              onCambiar={(valor) => {
                setHastaElegido(valor);
                reiniciarVistaPrevia();
              }}
              required
            />
          </Campo>
        ) : null}
        <Campo id="prog-hora" label="Hora" error={errores.hora} obligatorio>
          <input
            {...ariaError('prog-hora', errores.hora)}
            type="time"
            value={datos.hora}
            disabled={guardando}
            onChange={(e) => {
              set('hora', e.target.value);
              setFallidas({});
            }}
            required
          />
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
              {servicio ? <p className="prog-frecuencia__nota">{explicacionFrecuencia(servicio.frecuencia)}</p> : null}
              {fechas.length ? (
                <>
                  <p className="prog-frecuencia__nota" role="status">
                    {seleccionadas.length} de {fechas.length} fechas por confirmar.
                    {omitidas === 1 ? ' Se omitirá 1 fecha ya programada.' : omitidas > 1 ? ` Se omitirán ${omitidas} fechas ya programadas.` : ''}
                    {seleccionadas.length === 0 && (omitidas > 0 ? ' Elija otra hora o amplíe «Programar hasta» para programar más visitas.' : ' Marque al menos una fecha para continuar.')}
                  </p>
                  {recortada && siguiente ? (
                    <p className="prog-frecuencia__nota prog-frecuencia__nota--aviso">
                      Se muestran las primeras {MAXIMO_FECHAS} fechas, el máximo por envío. Para continuar, programe otro tramo desde el {etiquetaDiaCorta(siguiente)}.
                    </p>
                  ) : fechas.length === 1 && siguiente ? (
                    <p className="prog-frecuencia__nota prog-frecuencia__nota--aviso">
                      Hasta esa fecha solo cabe la visita de inicio: la siguiente sería el {etiquetaDiaCorta(siguiente)}. Amplíe «Programar hasta» para incluirla.
                    </p>
                  ) : null}
                  <ul className="prog-frecuencia__fechas">
                    {fechas.map((dia) => {
                      const hecha = programadas.has(dia);
                      const fallo = hecha ? undefined : fallidas[dia];
                      return (
                        <li key={dia}>
                          <label className="prog-frecuencia__fecha">
                            <input
                              type="checkbox"
                              value={dia}
                              checked={!hecha && !excluidas.includes(dia)}
                              disabled={guardando || hecha}
                              aria-describedby={fallo ? `prog-fallo-${dia}` : undefined}
                              onChange={(e) => {
                                const incluir = e.target.checked;
                                setExcluidas((prev) => incluir ? prev.filter((f) => f !== dia) : [...prev, dia]);
                              }}
                            />
                            <span>{etiquetaDiaCorta(dia)}{hecha ? <small>No disponible: este servicio ya tiene una visita ese día a las {datos.hora}.</small> : null}</span>
                          </label>
                          {fallo ? <small id={`prog-fallo-${dia}`} className="prog-frecuencia__fallo">{fallo}</small> : null}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <p className="prog-frecuencia__nota">
                  {errorHasta ? 'Corrija «Programar hasta» para ver las visitas previstas.' : 'Elija un servicio y una fecha de inicio a partir de hoy para ver las visitas previstas.'}
                </p>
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
      {mensajeGeneral ? (
        <p className="prog-error" role="alert">
          {mensajeGeneral}
        </p>
      ) : null}
      <div className="prog-form__acciones">
        <Button type="button" variant="secondary" disabled={guardando} onClick={limpiar}>Limpiar formulario</Button>
        <Button type="submit" variant="primary" disabled={guardando || (porFrecuencia && seleccionadas.length === 0)}>
          {faseEnvio === 'verificando' ? 'Verificando visitas…' : guardando ? 'Programando…' : porFrecuencia ? 'Confirmar visitas' : 'Programar visita'}
        </Button>
      </div>
    </form>
  );
}
