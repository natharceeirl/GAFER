import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ClientesListPage } from './ClientesListPage';
import { ClienteExpedientePage } from './ClienteExpedientePage';
import { NuevoClientePage } from './NuevoClientePage';
import { NuevoProyectoPage } from './NuevoProyectoPage';
import { NuevoServicioPage } from './NuevoServicioPage';
import { EstadoCargando, EstadoError } from '../components/EstadoConsulta';
import { PasosAltaRapida } from '../components/PasosAltaRapida';
import { ResumenAltaRapida } from '../components/ResumenAltaRapida';
import { PasoSedeAltaRapida } from '../components/PasoSedeAltaRapida';
import { PlanoAltaRapida } from '../components/PlanoAltaRapida';
import { pideElPlano, sedePrincipalRegistrada } from '../model/alta-rapida';
import { listarPlanos } from '../../mapa-murino/api/mapa-api';
import { mapaKeys } from '../../mapa-murino/api/use-mapa';
import type { ClienteFila } from '../model/cliente-fila';
import { TicketHeader } from '../../../shared/ui/molecules/TicketHeader';
import { camposDeError, conResumen, datosDeFila, periodoDelResumen, type ClienteListado } from '../model/cliente-mapper';
import { camposDeErrorProyecto, datosDeProyecto } from '../model/proyecto-mapper';
import { camposDeErrorServicio, datosDeServicio } from '../model/servicio-mapper';
import { etiquetaFrecuencia } from '../model/catalogos-servicio';
import { mensajeDeError } from '../../../shared/api/errores';
import { repartirError } from '../model/errores-servidor';
import type { EstadoTrabajo } from '@gafer/contracts';
import type { DatosCliente, DatosProyecto, DatosServicio } from '../model/validaciones';
import { useActivarCliente, useActualizarCliente, useCliente, useClientes, useCrearCliente, useDesactivarCliente } from '../api/use-clientes';
import {
  useActivarSede,
  useActivarServicio,
  useActualizarSede,
  useActualizarServicio,
  useCambiarEstadoTrabajo,
  useCrearSede,
  useCrearServicio,
  useDesactivarSede,
  useDesactivarServicio,
  useSedes,
} from '../api/use-sedes';
import { useEquipos } from '../../mantenimiento/api/use-equipos';
import { useInsumos } from '../../mantenimiento/api/use-insumos';
import { useResumenClientes } from '../../estadisticas/api/use-estadisticas';
import { useAgregarItemCatalogo, useCatalogosTexto } from '../../mantenimiento/api/use-catalogos-texto';
import { useTecnicosProgramables, useVisitasDelDia } from '../../programacion/api/use-programacion';
import { vistaTecnico } from '../model/vista-tecnico';
import { estacionesRojasDelCliente, periodoDelHistorial } from '../model/expediente';
import { useAlertasDelExpediente, useCarpetaCliente, useDocumentosDelCliente, useVisitasDelCliente } from '../api/use-expediente';
import { useDescargarPdf } from '../../documentos/api/use-documentos';
import { guardarArchivo } from '../../documentos/model/descarga';
import type { Rol } from '../../auth/model/roles';
import { fechaLocal } from '../../../shared/lib/fecha';
import { toast } from '../../../shared/lib/toast';

type Vista =
  | { tipo: 'lista' }
  // Alta rápida encadenada (GAF-99): cliente → sede → servicio → resumen; cada paso guarda antes de avanzar.
  | { tipo: 'alta-cliente' }
  | { tipo: 'alta-sede'; clienteId: string; aviso: string }
  | { tipo: 'alta-servicio'; clienteId: string; proyectoId: string; aviso: string | null }
  // Solo en desratización y si la sede aún no tiene plano: el plano del local, opcional.
  | { tipo: 'alta-plano'; clienteId: string; proyectoId: string }
  | { tipo: 'alta-resumen'; clienteId: string; proyectoId: string; aviso?: string | null }
  | { tipo: 'editar-cliente'; clienteId: string }
  | { tipo: 'expediente'; clienteId: string; aviso: string | null }
  | { tipo: 'nuevo-proyecto'; clienteId: string }
  | { tipo: 'editar-proyecto'; clienteId: string; proyectoId: string }
  | { tipo: 'nuevo-servicio'; clienteId: string; proyectoId: string }
  | { tipo: 'editar-servicio'; clienteId: string; proyectoId: string; servicioId: string };

interface ClientesModuleProps {
  rol: Rol;
  onAbrirMapaMurino: (clienteId: string) => void;
  /** Abre la pantalla de Programación desde el resumen del alta rápida, con cliente, sede y servicio ya elegidos. */
  onProgramarVisita?: (seleccion: { clienteId: string; proyectoId: string; servicioId: string | null }) => void;
  /** Abre directamente el paso 1 del alta rápida (acceso desde el panel de control); solo para el Administrador. */
  iniciarEnAltaRapida?: boolean;
  /** Abre directamente el expediente de este cliente (enlace desde una alerta del panel de control, GAF-69). */
  clienteInicial?: string | null;
}

/** Nombre con el que se muestra la maqueta de la app mientras no hay técnicos activos que mostrar. */
const TECNICO_GENERICO = 'Técnico operador';

/** Jerarquía CLIENTE → PROYECTO (sede) → SERVICIO (§7); clientes, sedes y servicios vienen del API. */
export function ClientesModule({
  rol,
  onAbrirMapaMurino,
  onProgramarVisita,
  iniciarEnAltaRapida = false,
  clienteInicial = null,
}: ClientesModuleProps) {
  /** Giros del negocio: salen del catálogo de texto editable (§7.7), de modo que un cambio en Mantenimiento se ve aquí. */
  const giros = useCatalogosTexto().data?.find((c) => c.id === 'giros')?.items ?? [];
  const agregarGiro = useAgregarItemCatalogo();
  /** Solo el Administrador da de alta clientes, sedes y servicios (§12, decisión C1). */
  const puedeDarDeAlta = rol === 'ADMINISTRADOR';
  const queryClient = useQueryClient();
  const [vista, setVista] = useState<Vista>(() =>
    iniciarEnAltaRapida && puedeDarDeAlta
      ? { tipo: 'alta-cliente' }
      : clienteInicial
        ? { tipo: 'expediente', clienteId: clienteInicial, aviso: null }
        : { tipo: 'lista' },
  );
  const [cambiosClientePendientes, setCambiosClientePendientes] = useState(false);
  const hoy = fechaLocal();
  /** El API entrega insumos y equipos solo a Administrador y Técnico: el Supervisor no los consulta. */
  const puedeLeerCatalogos = rol === 'ADMINISTRADOR';

  /** Último servicio y próximo vencimiento de cada cliente (GAF-71); el API de clientes no los trae. */
  const resumen = useResumenClientes(periodoDelResumen(hoy));
  const lista = useClientes();
  const clienteIdAbierto = vista.tipo === 'lista' || vista.tipo === 'alta-cliente' ? null : vista.clienteId;
  const ficha = useCliente(clienteIdAbierto);
  const sedes = useSedes(clienteIdAbierto);
  /** Visitas de hoy (GAF-72) y técnicos activos para la vista del técnico; solo se consultan con un expediente abierto. */
  const visitasHoy = useVisitasDelDia(clienteIdAbierto === null ? '' : hoy);
  const tecnicos = useTecnicosProgramables(clienteIdAbierto !== null);
  /**
   * Datos reales del expediente: documentos (numeración), carpeta de PDF, visitas del último año (vista del técnico) y
   * estaciones en rojo (alertas del panel). El historial acumulativo de servicios lo consulta su propio panel.
   */
  const documentos = useDocumentosDelCliente(clienteIdAbierto);
  const carpeta = useCarpetaCliente(clienteIdAbierto);
  const historial = useVisitasDelCliente(clienteIdAbierto, periodoDelHistorial(hoy));
  const alertas = useAlertasDelExpediente(clienteIdAbierto !== null);
  const descargarPdf = useDescargarPdf();
  const [descargando, setDescargando] = useState<string | null>(null);
  const [registrandoServicios, setRegistrandoServicios] = useState(false);
  /** Cliente recién registrado: al volver a la cartera aparece primero y resaltado (0.4). */
  const [clienteNuevo, setClienteNuevo] = useState<string | null>(null);
  const registroServicios = useRef<{ enCurso: boolean; guardados: DatosServicio[] }>({ enCurso: false, guardados: [] });
  const insumos = useInsumos(puedeLeerCatalogos && clienteIdAbierto !== null);
  const equipos = useEquipos(puedeLeerCatalogos && clienteIdAbierto !== null);
  const crear = useCrearCliente();
  const actualizar = useActualizarCliente();
  const activar = useActivarCliente();
  const desactivar = useDesactivarCliente();
  const crearSede = useCrearSede();
  const actualizarSede = useActualizarSede();
  const activarSede = useActivarSede();
  const desactivarSede = useDesactivarSede();
  const crearServicio = useCrearServicio();
  const actualizarServicio = useActualizarServicio();
  const activarServicio = useActivarServicio();
  const desactivarServicio = useDesactivarServicio();
  const cambiarEstadoTrabajo = useCambiarEstadoTrabajo();

  const erroresAlta = useMemo(() => (crear.error ? camposDeError(crear.error) : null), [crear.error]);
  const errorEdicion = actualizar.error ?? activar.error ?? desactivar.error;
  const erroresEdicion = useMemo(() => (errorEdicion ? camposDeError(errorEdicion) : null), [errorEdicion]);
  const cambiandoEstadoCliente = activar.isPending || desactivar.isPending;
  const guardandoFicha = actualizar.isPending || cambiandoEstadoCliente;

  const errorSede = crearSede.error ?? actualizarSede.error;
  const erroresSede = useMemo(() => (errorSede ? camposDeErrorProyecto(errorSede) : null), [errorSede]);
  const errorServicio = crearServicio.error ?? actualizarServicio.error;
  const erroresServicio = useMemo(() => (errorServicio ? camposDeErrorServicio(errorServicio) : null), [errorServicio]);
  const cambiandoEstado =
    activarSede.isPending || desactivarSede.isPending || activarServicio.isPending || desactivarServicio.isPending || cambiarEstadoTrabajo.isPending;
  const erroresEstadoTrabajo = useMemo(() => {
    if (!cambiarEstadoTrabajo.error) return null;
    const { campos, general } = repartirError(cambiarEstadoTrabajo.error, (ruta) => (ruta === 'motivo' ? 'motivo' : null));
    return { motivo: campos.motivo, general: campos.motivo ? null : general };
  }, [cambiarEstadoTrabajo.error]);
  const errorEstado = activarSede.error ?? desactivarSede.error ?? activarServicio.error ?? desactivarServicio.error;
  const errorCatalogos = insumos.error ?? equipos.error;
  const tiposRegistrados = registroServicios.current.guardados.map((s) => s.tipo).join(', ');
  const avisoRegistroParcial = !registrandoServicios && tiposRegistrados
    ? `Ya se guardaron los siguientes servicios: ${tiposRegistrados}. Se omitirán al reintentar.`
    : null;

  function irA(siguiente: Vista) {
    for (const mutacion of [
      crear,
      actualizar,
      activar,
      desactivar,
      crearSede,
      actualizarSede,
      activarSede,
      desactivarSede,
      crearServicio,
      actualizarServicio,
      activarServicio,
      desactivarServicio,
      cambiarEstadoTrabajo,
    ]) {
      mutacion.reset();
    }
    setCambiosClientePendientes(false);
    registroServicios.current.guardados = [];
    setVista(siguiente);
  }

  async function registrarGiro(item: string) {
    try {
      await agregarGiro.mutateAsync({ id: 'giros', item });
      toast.exito('Giro registrado.');
    } catch (error) {
      toast.error(mensajeDeError(error));
      throw error;
    }
  }

  async function registrarCliente(d: DatosCliente, anticipacion: number) {
    try {
      const creado = await crear.mutateAsync({ datos: d, anticipacionAlertaDias: anticipacion });
      toast.exito(`Cliente ${d.codigoCorto} registrado.`);
      setClienteNuevo(creado.id);
      irA({ tipo: 'alta-sede', clienteId: creado.id, aviso: `Ahora agregue la primera sede de ${d.codigoCorto}.` });
    } catch {
      // El error queda en el formulario, junto al campo o en el resumen.
    }
  }

  async function guardarFicha(cliente: ClienteFila, d: DatosCliente, anticipacion: number) {
    try {
      await actualizar.mutateAsync({ id: cliente.id, datos: d, anticipacionAlertaDias: anticipacion });
    } catch {
      // El error de la ficha queda en el formulario.
      return;
    }
    try {
      if (d.estado !== cliente.estado) await (d.estado === 'ACTIVO' ? activar : desactivar).mutateAsync(cliente.id);
      toast.exito('Ficha del cliente actualizada.');
      irA({ tipo: 'expediente', clienteId: cliente.id, aviso: null });
    } catch (error) {
      // El cambio de estado no tiene campo en el formulario: su error se avisa aparte.
      toast.error(mensajeDeError(error));
    }
  }

  async function registrarProyecto(clienteId: string, d: DatosProyecto) {
    try {
      await crearSede.mutateAsync({ clienteId, datos: d });
      toast.exito(`Sede ${d.nombre} registrada. Ya puede agregarle servicios.`);
      irA({ tipo: 'expediente', clienteId, aviso: null });
    } catch {
      // El error queda en el formulario.
    }
  }

  /** Paso 2 del alta rápida (formulario completo o sede PRINCIPAL): la sede recién creada pasa directo al paso 3. */
  async function registrarSedeAltaRapida(clienteId: string, d: DatosProyecto) {
    try {
      const sede = await crearSede.mutateAsync({ clienteId, datos: d });
      toast.exito(`Sede ${sede.nombre} registrada.`);
      irA({ tipo: 'alta-servicio', clienteId, proyectoId: sede.id, aviso: `Ahora agregue el servicio contratado de la sede ${sede.nombre}.` });
    } catch {
      // El error queda en el formulario.
    }
  }

  async function registrarServicios(clienteId: string, proyectoId: string, nombreSede: string, servicios: DatosServicio[]) {
    const registro = registroServicios.current;
    if (registro.enCurso) return;
    registro.enCurso = true;
    setRegistrandoServicios(true);
    let tipoEnCurso: DatosServicio['tipo'] = '';
    try {
      for (const datos of servicios) {
        // Si una solicitud falla, el siguiente intento conserva los servicios ya confirmados por el API.
        if (registro.guardados.some((s) => s.tipo === datos.tipo)) continue;
        tipoEnCurso = datos.tipo;
        await crearServicio.mutateAsync({ proyectoId, datos });
        registro.guardados.push(datos);
      }
      const { guardados } = registro;
      const confirmacion = guardados.length === 1 ? 'Servicio registrado.' : `${guardados.length} servicios registrados.`;
      const primero = guardados[0];
      toast.exito(guardados.length === 1 && primero?.frecuencia
        ? `Servicio ${primero.tipo} (${etiquetaFrecuencia(primero.frecuencia).toLowerCase()}) registrado en ${nombreSede}.`
        : confirmacion);
      if (vista.tipo === 'alta-servicio') {
        const faltaPlano = guardados.some((s) => pideElPlano(s.tipo)) && !(await tienePlano(proyectoId));
        irA({ tipo: faltaPlano ? 'alta-plano' : 'alta-resumen', clienteId, proyectoId });
        return;
      }
      irA({ tipo: 'expediente', clienteId, aviso: null });
    } catch (error) {
      // El error queda en el formulario; con varios servicios, el toast dice cuál faltó registrar.
      if (servicios.length > 1 && tipoEnCurso) toast.error(`No se pudo registrar ${tipoEnCurso}. ${mensajeDeError(error)}`);
    } finally {
      registro.enCurso = false;
      setRegistrandoServicios(false);
    }
  }

  /** Si no se puede consultar, se ofrece cargar el plano igual: es opcional y se puede omitir. */
  async function tienePlano(proyectoId: string): Promise<boolean> {
    try {
      const planos = await queryClient.fetchQuery({ queryKey: mapaKeys.planos(proyectoId), queryFn: () => listarPlanos(proyectoId) });
      return planos.length > 0;
    } catch {
      return false;
    }
  }

  async function guardarProyecto(clienteId: string, proyectoId: string, d: DatosProyecto) {
    try {
      await actualizarSede.mutateAsync({ id: proyectoId, datos: d });
      toast.exito(`Sede ${d.nombre} actualizada.`);
      irA({ tipo: 'expediente', clienteId, aviso: null });
    } catch {
      // El error queda en el formulario.
    }
  }

  async function guardarServicio(clienteId: string, servicioId: string, tipo: string, d: DatosServicio) {
    try {
      await actualizarServicio.mutateAsync({ id: servicioId, datos: d });
      toast.exito(`Servicio ${tipo} actualizado.`);
      irA({ tipo: 'expediente', clienteId, aviso: null });
    } catch {
      // El error queda en el formulario.
    }
  }

  function cambiarEstadoCliente(cliente: ClienteListado, activa: boolean) {
    (activa ? activar : desactivar).mutate(cliente.id, {
      onSuccess: () => toast.exito(activa ? 'Cliente reactivado.' : 'Cliente desactivado.'),
      onError: (error) => toast.error(mensajeDeError(error)),
    });
  }

  function cambiarEstadoProyecto(proyectoId: string, activa: boolean) {
    activarSede.reset();
    desactivarSede.reset();
    (activa ? activarSede : desactivarSede).mutate(proyectoId, {
      onSuccess: () => toast.exito(activa ? 'Sede reactivada.' : 'Sede desactivada.'),
    });
  }

  function cambiarEstadoServicio(servicioId: string, activa: boolean) {
    activarServicio.reset();
    desactivarServicio.reset();
    (activa ? activarServicio : desactivarServicio).mutate(servicioId, {
      onSuccess: () => toast.exito(activa ? 'Servicio reactivado.' : 'Servicio desactivado.'),
    });
  }

  async function descargar(documentoId: string, nombre: string) {
    setDescargando(documentoId);
    try {
      guardarArchivo(await descargarPdf.mutateAsync(documentoId), nombre);
    } catch {
      // El error queda en la mutación y se muestra en la carpeta.
    } finally {
      setDescargando(null);
    }
  }

  /** GAF-99: resuelve `true` si el servidor aceptó el cambio; el error queda en la mutación para mostrarlo. */
  async function cambiarTrabajo(servicioId: string, estado: EstadoTrabajo, motivo?: string): Promise<boolean> {
    cambiarEstadoTrabajo.reset();
    try {
      await cambiarEstadoTrabajo.mutateAsync({ id: servicioId, estado, motivo });
      return true;
    } catch {
      return false;
    }
  }

  const cliente = ficha.data ? conResumen(ficha.data, resumen.data?.clientes) : undefined;
  const proyectos = sedes.data ?? [];
  const volverLista = () => irA({ tipo: 'lista' });
  const verExpediente = (clienteId: string) => irA({ tipo: 'expediente', clienteId, aviso: null });

  if (vista.tipo === 'alta-cliente' && puedeDarDeAlta) {
    return (
      <PasosAltaRapida paso={1} cambiosPendientes={cambiosClientePendientes} onVolverLista={volverLista} enviando={crear.isPending}>
        <NuevoClientePage
          giros={giros}
          enviando={crear.isPending}
          erroresServidor={erroresAlta?.campos}
          errorGeneral={erroresAlta?.general}
          onRegistrar={registrarCliente}
          onAgregarGiro={registrarGiro}
          onCambioPendiente={setCambiosClientePendientes}
        />
      </PasosAltaRapida>
    );
  }

  if (vista.tipo !== 'lista' && vista.tipo !== 'alta-cliente' && !cliente) {
    const { clienteId } = vista;
    const estadoFicha = (
      <div className="clientes-page__body">
        {ficha.isError ? (
          <EstadoError mensaje={mensajeDeError(ficha.error)} onReintentar={() => void ficha.refetch()} />
        ) : (
          <EstadoCargando mensaje="Cargando la ficha del cliente…" />
        )}
      </div>
    );
    const paso = vista.tipo === 'alta-sede' ? 2
      : vista.tipo === 'alta-servicio' ? 3
      : vista.tipo === 'alta-plano' ? 'plano'
      : vista.tipo === 'alta-resumen' ? 4
      : null;
    if (puedeDarDeAlta && paso !== null) {
      return (
        <PasosAltaRapida paso={paso} onVolverLista={volverLista} onVerExpediente={() => verExpediente(clienteId)}>
          {estadoFicha}
        </PasosAltaRapida>
      );
    }

    return (
      <div className="clientes-page">
        <TicketHeader
          code="FICHA DE CLIENTE"
          title="Cliente"
          meta="Expediente digital"
          action={
            <button type="button" className="expediente-page__volver" onClick={volverLista}>
              ← Volver a la cartera
            </button>
          }
        />
        {estadoFicha}
      </div>
    );
  }

  if (
    (vista.tipo === 'alta-sede' || vista.tipo === 'alta-servicio' || vista.tipo === 'alta-plano' || vista.tipo === 'alta-resumen') &&
    puedeDarDeAlta &&
    cliente
  ) {
    const abrirExpediente = () => verExpediente(cliente.id);

    if (vista.tipo === 'alta-sede') {
      return (
        <PasosAltaRapida paso={2} onVolverLista={volverLista} onVerExpediente={abrirExpediente} enviando={crearSede.isPending}>
          <PasoSedeAltaRapida
            cliente={cliente}
            nombresExistentes={proyectos.map((p) => p.nombre)}
            avisoContextual={vista.aviso}
            sedePrincipalId={sedePrincipalRegistrada(proyectos)?.id ?? null}
            enviando={crearSede.isPending}
            erroresServidor={erroresSede?.campos}
            errorGeneral={erroresSede?.general}
            onRegistrar={(d) => void registrarSedeAltaRapida(cliente.id, d)}
            onUsarSede={(proyectoId) =>
              irA({ tipo: 'alta-servicio', clienteId: cliente.id, proyectoId, aviso: 'Se usará la sede PRINCIPAL ya registrada. Ahora agregue el servicio contratado.' })
            }
          />
        </PasosAltaRapida>
      );
    }

    const sede = proyectos.find((p) => p.id === vista.proyectoId);
    if (!sede) {
      return (
        <PasosAltaRapida paso={vista.tipo === 'alta-resumen' ? 4 : vista.tipo === 'alta-plano' ? 'plano' : 3} onVolverLista={volverLista} onVerExpediente={abrirExpediente}>
          <div className="clientes-page__body">
            {sedes.isError ? (
              <EstadoError mensaje={mensajeDeError(sedes.error)} onReintentar={() => void sedes.refetch()} />
            ) : (
              <EstadoCargando mensaje="Cargando la sede…" />
            )}
          </div>
        </PasosAltaRapida>
      );
    }

    if (vista.tipo === 'alta-servicio') {
      return (
        <PasosAltaRapida
          paso={3}
          onVolverLista={volverLista}
          onVerExpediente={abrirExpediente}
          enviando={registrandoServicios}
        >
          <NuevoServicioPage
            cliente={cliente}
            proyecto={sede}
            insumos={insumos.data ?? []}
            equipos={equipos.data ?? []}
            cargandoCatalogos={insumos.isPending || equipos.isPending}
            errorCatalogos={errorCatalogos ? mensajeDeError(errorCatalogos) : null}
            onReintentarCatalogos={() => {
              if (insumos.isError) void insumos.refetch();
              if (equipos.isError) void equipos.refetch();
            }}
            enviando={registrandoServicios}
            erroresServidor={erroresServicio?.campos}
            errorGeneral={erroresServicio?.general}
            avisoContextual={avisoRegistroParcial ?? vista.aviso}
            onGuardar={(d) => void registrarServicios(cliente.id, sede.id, sede.nombre, [d])}
            onGuardarVarios={(varios) => void registrarServicios(cliente.id, sede.id, sede.nombre, varios)}
          />
        </PasosAltaRapida>
      );
    }

    if (vista.tipo === 'alta-plano') {
      const irAlResumen = (aviso: string | null) => {
        if (aviso) toast.exito(aviso);
        irA({ tipo: 'alta-resumen', clienteId: cliente.id, proyectoId: sede.id, aviso: null });
      };
      return (
        <PlanoAltaRapida
          codigoCliente={cliente.codigoCorto}
          proyectoId={sede.id}
          nombreSede={sede.nombre}
          onListo={irAlResumen}
          onVolverLista={volverLista}
          onVerExpediente={abrirExpediente}
        />
      );
    }

    return (
      <PasosAltaRapida paso={4}>
        <ResumenAltaRapida
          cliente={cliente}
          sede={sede}
          aviso={vista.aviso ?? null}
          onAgregarServicio={() => irA({ tipo: 'alta-servicio', clienteId: cliente.id, proyectoId: sede.id, aviso: null })}
          onVerExpediente={abrirExpediente}
          onVolverLista={volverLista}
          onProgramarVisita={onProgramarVisita}
        />
      </PasosAltaRapida>
    );
  }

  if (vista.tipo === 'editar-cliente' && puedeDarDeAlta && cliente) {
    return (
      <NuevoClientePage
        giros={giros}
        inicial={datosDeFila(cliente)}
        anticipacionInicial={cliente.anticipacionAlertaDias}
        enviando={guardandoFicha}
        erroresServidor={erroresEdicion?.campos}
        errorGeneral={erroresEdicion?.general}
        onRegistrar={(d, anticipacion) => void guardarFicha(cliente, d, anticipacion)}
        onAgregarGiro={registrarGiro}
        onCancelar={() => irA({ tipo: 'expediente', clienteId: cliente.id, aviso: null })}
      />
    );
  }

  if (vista.tipo === 'nuevo-proyecto' && puedeDarDeAlta && cliente) {
    return (
      <NuevoProyectoPage
        cliente={cliente}
        nombresExistentes={proyectos.map((p) => p.nombre)}
        enviando={crearSede.isPending}
        erroresServidor={erroresSede?.campos}
        errorGeneral={erroresSede?.general}
        onRegistrar={(d) => void registrarProyecto(cliente.id, d)}
        onCancelar={() => irA({ tipo: 'expediente', clienteId: cliente.id, aviso: null })}
      />
    );
  }

  if (vista.tipo === 'editar-proyecto' && puedeDarDeAlta && cliente) {
    const proyecto = proyectos.find((p) => p.id === vista.proyectoId);
    if (proyecto) {
      return (
        <NuevoProyectoPage
          cliente={cliente}
          nombresExistentes={proyectos.filter((p) => p.id !== proyecto.id).map((p) => p.nombre)}
          inicial={datosDeProyecto(proyecto)}
          enviando={actualizarSede.isPending}
          erroresServidor={erroresSede?.campos}
          errorGeneral={erroresSede?.general}
          onRegistrar={(d) => void guardarProyecto(cliente.id, proyecto.id, d)}
          onCancelar={() => irA({ tipo: 'expediente', clienteId: cliente.id, aviso: null })}
        />
      );
    }
  }

  if ((vista.tipo === 'nuevo-servicio' || vista.tipo === 'editar-servicio') && puedeDarDeAlta && cliente) {
    const proyecto = proyectos.find((p) => p.id === vista.proyectoId);
    const servicio = vista.tipo === 'editar-servicio' ? proyecto?.servicios.find((s) => s.id === vista.servicioId) : undefined;
    if (proyecto && (vista.tipo === 'nuevo-servicio' || servicio)) {
      return (
        <NuevoServicioPage
          cliente={cliente}
          proyecto={proyecto}
          insumos={insumos.data ?? []}
          equipos={equipos.data ?? []}
          inicial={servicio ? datosDeServicio(servicio) : undefined}
          cargandoCatalogos={insumos.isPending || equipos.isPending}
          errorCatalogos={errorCatalogos ? mensajeDeError(errorCatalogos) : null}
          onReintentarCatalogos={() => {
            if (insumos.isError) void insumos.refetch();
            if (equipos.isError) void equipos.refetch();
          }}
          enviando={registrandoServicios || actualizarServicio.isPending}
          erroresServidor={erroresServicio?.campos}
          errorGeneral={erroresServicio?.general}
          avisoContextual={avisoRegistroParcial}
          onGuardar={(d) =>
            servicio
              ? void guardarServicio(cliente.id, servicio.id, servicio.tipoServicio, d)
              : void registrarServicios(cliente.id, proyecto.id, proyecto.nombre, [d])
          }
          onGuardarVarios={servicio ? undefined : (varios) => void registrarServicios(cliente.id, proyecto.id, proyecto.nombre, varios)}
          onCancelar={() => irA({ tipo: 'expediente', clienteId: cliente.id, aviso: null })}
        />
      );
    }
  }

  if (vista.tipo !== 'lista' && vista.tipo !== 'alta-cliente' && cliente) {
    const estacionesRojo = estacionesRojasDelCliente(alertas.data?.alertas, cliente.id);
    const contrataDesratizacion = proyectos.some((p) =>
      p.estado === 'ACTIVO' && p.servicios.some((s) => s.estado === 'ACTIVO' && s.tipoServicio === 'DRT'),
    );
    return (
      <ClienteExpedientePage
        cliente={cliente}
        proyectos={proyectos}
        cargandoProyectos={sedes.isPending}
        errorProyectos={sedes.isError ? mensajeDeError(sedes.error) : null}
        onReintentarProyectos={() => void sedes.refetch()}
        cambiandoEstado={cambiandoEstado}
        errorEstado={errorEstado ? mensajeDeError(errorEstado) : null}
        documentos={{
          datos: documentos.data ?? [],
          cargando: documentos.isPending,
          error: documentos.isError ? mensajeDeError(documentos.error) : null,
          onReintentar: () => void documentos.refetch(),
        }}
        carpeta={{
          datos: carpeta.data?.documentos ?? [],
          cargando: carpeta.isPending,
          error: carpeta.isError ? mensajeDeError(carpeta.error) : null,
          onReintentar: () => void carpeta.refetch(),
        }}
        hoy={hoy}
        programaRoedores={
          contrataDesratizacion
            ? {
                datos: estacionesRojo,
                cargando: alertas.isPending,
                error: alertas.isError ? mensajeDeError(alertas.error) : null,
                onReintentar: () => void alertas.refetch(),
              }
            : null
        }
        onDescargarPdf={(id, nombre) => void descargar(id, nombre)}
        descargandoPdf={descargando}
        errorDescarga={descargarPdf.isError ? mensajeDeError(descargarPdf.error) : null}
        vistaApp={{
          tecnico: tecnicos.data?.[0]?.nombreCompleto ?? TECNICO_GENERICO,
          estadoVisitasHoy: visitasHoy.isPending ? 'cargando' : visitasHoy.isError ? 'error' : 'listo',
          sedes: vistaTecnico({
            cliente,
            proyectos,
            historial: historial.data ?? [],
            visitas: visitasHoy.data ?? [],
            hoy,
            insumos: insumos.data ?? [],
            equipos: equipos.data ?? [],
            estacionesRojo,
          }).sedes,
        }}
        puedeDarDeAlta={puedeDarDeAlta}
        aviso={vista.tipo === 'expediente' ? vista.aviso : null}
        onVolver={() => irA({ tipo: 'lista' })}
        onEditarFicha={() => irA({ tipo: 'editar-cliente', clienteId: cliente.id })}
        onNuevoProyecto={() => irA({ tipo: 'nuevo-proyecto', clienteId: cliente.id })}
        onEditarProyecto={(proyectoId) => irA({ tipo: 'editar-proyecto', clienteId: cliente.id, proyectoId })}
        onCambiarEstadoProyecto={cambiarEstadoProyecto}
        onNuevoServicio={(proyectoId) => irA({ tipo: 'nuevo-servicio', clienteId: cliente.id, proyectoId })}
        onEditarServicio={(proyectoId, servicioId) => irA({ tipo: 'editar-servicio', clienteId: cliente.id, proyectoId, servicioId })}
        onCambiarEstadoServicio={cambiarEstadoServicio}
        onCambiarEstadoTrabajo={cambiarTrabajo}
        errorEstadoTrabajo={erroresEstadoTrabajo}
        onAbrirMapaMurino={() => onAbrirMapaMurino(cliente.id)}
      />
    );
  }

  return (
    <ClientesListPage
      clientes={(lista.data ?? []).map((c) => conResumen(c, resumen.data?.clientes))}
      cargando={lista.isPending}
      error={lista.isError ? mensajeDeError(lista.error) : null}
      onReintentar={() => void lista.refetch()}
      onAbrirCliente={(c) => irA({ tipo: 'expediente', clienteId: c.id, aviso: null })}
      onEditarCliente={puedeDarDeAlta ? (c) => irA({ tipo: 'editar-cliente', clienteId: c.id }) : undefined}
      onCambiarEstadoCliente={puedeDarDeAlta ? cambiarEstadoCliente : undefined}
      cambiandoEstado={cambiandoEstadoCliente}
      puedeCrearCliente={puedeDarDeAlta}
      onNuevoCliente={() => irA({ tipo: 'alta-cliente' })}
      resaltarId={clienteNuevo}
    />
  );
}
