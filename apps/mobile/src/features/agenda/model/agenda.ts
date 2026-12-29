import { create } from 'zustand';
import {
  AgendaResponse,
  SedeAtencion,
  SedesActivasResponse,
  ServicioAtencion,
  VisitaProgramada,
  EstadoCampo,
  TipoServicio,
  ResumenServicioTecnico,
  DatosCorreccion,
  type UltimaVisitaServicio,
} from '@gafer/contracts';
import { useBorradorStore, MENSAJE_ERROR_PERSISTENCIA, type BorradorInspeccion } from '../../operaciones/model/use-borrador-store';
import { BorradorRepository } from '../../operaciones/model/borrador-repository';
import {
  EnviosServicioRepository,
  type EnvioServicio,
  type EstadoCierreServicio,
} from '../../operaciones/model/envios-servicio.repository';
import { OutboxQueue } from '../../../shared/db/outbox';
import {
  EquipoCatalogoItem,
  EQUIPOS_CATALOGO_SEMILLA,
  INSUMOS_CATALOGO_SEMILLA,
  InsumoServicioConfig,
} from '../../operaciones/model/formulario-campo';
import { generarUuid } from '../../../shared/utils/uuid';
import { ApiError, ErrorDeConexion, MENSAJE_SESION_VENCIDA, SesionVencidaError } from '../../../shared/api/api-client';
import { construirCorreccion } from '../../operaciones/model/correccion-servicio';
import { etiquetaTipoServicio } from '../../operaciones/model/formato-servicio';

export type ModoFiltroAgenda = 'MIS_VISITAS' | 'TODAS' | 'DISPONIBLES';
export type TipoPrioridadVisita = 'ASIGNADA' | 'ABIERTA' | 'OTRO_TECNICO';

export interface GrupoSedesCliente {
  clienteId: string;
  clienteRazonSocial: string;
  sedes: SedeActiva[];
}

export type ElementoListaAgenda =
  | { tipo: 'SECCION'; id: string; titulo: string; cantidad: number }
  | { tipo: 'VISITA'; id: string; visita: ItemAgenda };

export interface ItemAgenda extends VisitaProgramada {
  clienteRazonSocial: string;
  sedeNombre: string;
  sedeDireccion: string;
  servicioTipo: string;
  tipoServicio?: TipoServicio;
  requiereCertificado?: boolean;
  insumosAutorizados?: Array<string | InsumoServicioConfig>;
  dosisReferencial?: Record<string, string>;
  equiposAutorizados?: Array<string | EquipoCatalogoItem>;
  tecnicoTitularNombre?: string | null;
  numeroOrden?: string;
  /** Observaciones del servicio contratado (spec §7.3), de solo lectura. */
  servicioObservaciones?: string | null;
  contactoSede?: { nombre: string; cargo: string } | null;
  ultimaVisita?: UltimaVisitaServicio | null;
  /** Superficie a tratar del contrato (§7.3), en m². Agendas guardadas antes no la traen. */
  areaTratarM2?: number | null;
}

/** Sede activa para atender sin visita programada, con los servicios que el técnico puede elegir (GAF-113). */
export interface SedeActiva {
  /** Identificador del proyecto (la sede) en el servidor. */
  id: string;
  clienteId: string;
  clienteRazonSocial: string;
  nombre: string;
  direccionSede: string;
  distrito: string;
  contactoSede?: { nombre: string; cargo: string } | null;
  servicios: ServicioAtencion[];
}

export function aSedeActiva(sede: SedeAtencion): SedeActiva {
  return {
    id: sede.proyectoId,
    clienteId: sede.clienteId,
    clienteRazonSocial: sede.clienteRazonSocial,
    nombre: sede.sedeNombre,
    direccionSede: sede.sedeDireccion,
    distrito: sede.distrito,
    ...(sede.contactoSede ? { contactoSede: sede.contactoSede } : {}),
    servicios: sede.servicios,
  };
}

/**
 * Clasifica la relación de la visita respecto al técnico actual (Decisión C12 / Spec §8.1).
 * - ASIGNADA: El técnico actual es el titular explícito.
 * - ABIERTA: La visita no tiene técnico titular asignado (disponible para cualquier técnico).
 * - OTRO_TECNICO: La visita tiene asignado a otro titular (colaboración/contingencia).
 */
export function clasificarPrioridadVisita(
  item: Pick<ItemAgenda, 'tecnicoTitularId'>,
  tecnicoId: string,
): TipoPrioridadVisita {
  if (!item.tecnicoTitularId) {
    return 'ABIERTA';
  }
  return item.tecnicoTitularId === tecnicoId ? 'ASIGNADA' : 'OTRO_TECNICO';
}

/**
 * Ordena las visitas cronológicamente por hora (HH:mm).
 */
export function ordenarAgendaPorHora(items: ItemAgenda[]): ItemAgenda[] {
  return [...items].sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? ''));
}

/**
 * Filtra los elementos de la agenda según la vista seleccionada por el técnico.
 */
export function filtrarAgendaPorTecnico(
  items: ItemAgenda[],
  tecnicoId: string,
  modo: ModoFiltroAgenda,
): ItemAgenda[] {
  switch (modo) {
    case 'MIS_VISITAS':
      return items.filter((item) => item.tecnicoTitularId === tecnicoId);
    case 'DISPONIBLES':
      return items.filter((item) => item.tecnicoTitularId === null);
    case 'TODAS':
    default:
      return items;
  }
}

/**
 * Normaliza texto para búsqueda insensible a mayúsculas y tildes/diacríticos.
 */
export function normalizarTextoBusqueda(texto: string | null | undefined): string {
  return (texto ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Filtra la lista de sedes activas por texto (nombre, cliente, distrito, dirección o servicio,
 * sin distinguir tildes) y opcionalmente por tipo de servicio.
 */
export function filtrarSedesActivas(
  sedes: SedeActiva[],
  busqueda: string,
  tipoServicio?: TipoServicio | null,
): SedeActiva[] {
  const termino = normalizarTextoBusqueda(busqueda);

  const filtradas: SedeActiva[] = [];
  for (const sede of sedes) {
    const serviciosActivos = tipoServicio
      ? sede.servicios.filter((srv) => srv.tipoServicio === tipoServicio)
      : sede.servicios;

    if (tipoServicio && serviciosActivos.length === 0) {
      continue;
    }

    if (termino) {
      const coincideSede =
        normalizarTextoBusqueda(sede.nombre).includes(termino) ||
        normalizarTextoBusqueda(sede.clienteRazonSocial).includes(termino) ||
        normalizarTextoBusqueda(sede.distrito).includes(termino) ||
        normalizarTextoBusqueda(sede.direccionSede).includes(termino) ||
        serviciosActivos.some(
          (srv) =>
            normalizarTextoBusqueda(srv.tipoServicio).includes(termino) ||
            normalizarTextoBusqueda(etiquetaTipoServicio(srv.tipoServicio)).includes(termino),
        );
      if (!coincideSede) continue;
    }

    filtradas.push(tipoServicio ? { ...sede, servicios: serviciosActivos } : sede);
  }

  return filtradas;
}

/**
 * Agrupa sedes activas por cliente preservando el orden recibido.
 */
export function agruparSedesPorCliente(sedes: SedeActiva[]): GrupoSedesCliente[] {
  const mapa = new Map<string, GrupoSedesCliente>();
  for (const sede of sedes) {
    const existente = mapa.get(sede.clienteId);
    if (existente) {
      existente.sedes.push(sede);
    } else {
      mapa.set(sede.clienteId, {
        clienteId: sede.clienteId,
        clienteRazonSocial: sede.clienteRazonSocial,
        sedes: [sede],
      });
    }
  }
  return Array.from(mapa.values());
}

/**
 * Devuelve los tipos de servicio únicos presentes en las sedes activas, ordenados alfabéticamente.
 */
export function extraerTiposServicioSedes(sedes: SedeActiva[]): TipoServicio[] {
  const tipos = new Set<TipoServicio>();
  for (const sede of sedes) {
    for (const srv of sede.servicios) {
      tipos.add(srv.tipoServicio);
    }
  }
  return Array.from(tipos).sort();
}

/**
 * Arma la lista unificada de visitas de hoy para la pestaña Agenda:
 * primero las asignadas al técnico y debajo las disponibles (sin titular).
 */
export function construirListaAgendaHoy(
  items: ItemAgenda[],
  tecnicoId: string,
): ElementoListaAgenda[] {
  const asignadas = filtrarAgendaPorTecnico(items, tecnicoId, 'MIS_VISITAS');
  const disponibles = filtrarAgendaPorTecnico(items, tecnicoId, 'DISPONIBLES');
  const resultado: ElementoListaAgenda[] = [];

  if (asignadas.length > 0) {
    resultado.push({
      tipo: 'SECCION',
      id: 'seccion-asignadas',
      titulo: 'Asignadas a usted',
      cantidad: asignadas.length,
    });
    for (const visita of asignadas) {
      resultado.push({ tipo: 'VISITA', id: visita.id, visita });
    }
  }

  if (disponibles.length > 0) {
    resultado.push({
      tipo: 'SECCION',
      id: 'seccion-disponibles',
      titulo: 'Disponibles · sin asignar',
      cantidad: disponibles.length,
    });
    for (const visita of disponibles) {
      resultado.push({ tipo: 'VISITA', id: visita.id, visita });
    }
  }

  return resultado;
}

/** Qué visita se atiende en el teléfono para un servicio (null: atención en sede sin visita) y cómo va su cierre. */
export interface AtencionServicio {
  visitaId: string | null;
  cierre: EstadoCierreServicio;
  /** Notice the server returned with the confirmed closing (for example, supplies it does not know). */
  aviso?: string;
}

/**
 * Cómo se ve cada visita en la agenda:
 * - PENDIENTE: se puede atender.
 * - EN_CURSO: es la visita que se está atendiendo (se continúa).
 * - EN_ESPERA: otra visita del mismo servicio se está atendiendo o espera su envío; esta queda programada y se atiende
 *   después (el borrador es uno por servicio: abrirla mezclaría los datos de las dos visitas).
 * - ATENDIDA: el servidor ya la tiene cerrada o en revisión.
 * - CERRADA: se finalizó en este teléfono.
 */
export type EstadoVisitaAgenda = 'PENDIENTE' | 'EN_CURSO' | 'EN_ESPERA' | 'ATENDIDA' | 'CERRADA';

export interface ContextoEstadosVisitas {
  /** Servicios con un borrador abierto del técnico en este teléfono. */
  serviciosEnCurso: ReadonlySet<string>;
  /** Servicios finalizados en este teléfono (esperan envío o el servidor confirmó el cierre hoy). */
  serviciosCerrados: readonly string[];
  atenciones: Readonly<Record<string, AtencionServicio>>;
}

/**
 * Estado de cada visita del día (§8.1: el técnico ve todos los servicios programados del día). Con dos visitas del mismo
 * servicio, solo la que se atiende figura en curso o cerrada; la otra se ve programada. Si el teléfono no sabe qué
 * visita se atiende (borrador de la versión anterior o atención en sede), se toma la primera del día aún sin atender.
 */
export function estadosVisitasAgenda(
  items: readonly ItemAgenda[],
  contexto: ContextoEstadosVisitas,
): Record<string, EstadoVisitaAgenda> {
  const cerrados = new Set(contexto.serviciosCerrados);
  const porServicio = new Map<string, ItemAgenda[]>();
  for (const item of ordenarAgendaPorHora([...items])) {
    porServicio.set(item.servicioId, [...(porServicio.get(item.servicioId) ?? []), item]);
  }

  const estados: Record<string, EstadoVisitaAgenda> = {};
  for (const [servicioId, visitas] of porServicio) {
    const enCurso = contexto.serviciosEnCurso.has(servicioId);
    const cerrado = cerrados.has(servicioId);
    const atencion = contexto.atenciones[servicioId];
    const duenoRegistrado = visitas.find((v) => v.id === atencion?.visitaId)?.id;
    const dueno = duenoRegistrado ?? (visitas.find((v) => v.estadoCampo !== 'EN_REVISION') ?? visitas[0]).id;
    // Con el cierre ya confirmado por el servidor, otra visita del servicio es una atención nueva.
    const cierreConfirmado = cerrado && !enCurso && duenoRegistrado !== undefined && atencion?.cierre === 'CERRADO';

    for (const v of visitas) {
      const atendida = v.estadoCampo === 'EN_REVISION';
      if (!enCurso && !cerrado) estados[v.id] = atendida ? 'ATENDIDA' : 'PENDIENTE';
      else if (v.id === dueno) estados[v.id] = cerrado ? 'CERRADA' : atendida ? 'ATENDIDA' : 'EN_CURSO';
      else if (atendida) estados[v.id] = 'ATENDIDA';
      else estados[v.id] = cierreConfirmado ? 'PENDIENTE' : 'EN_ESPERA';
    }
  }
  return estados;
}

/**
 * Whether a service's send result belongs to this visit. The result is stored per service, so when the service has
 * several visits on the day only the one that was attended shows it; the others are still pending work.
 */
export function envioCorrespondeAVisita(
  visita: ItemAgenda,
  items: readonly ItemAgenda[],
  estados: Readonly<Record<string, EstadoVisitaAgenda>>,
  atenciones: Readonly<Record<string, AtencionServicio>>,
): boolean {
  const delServicio = items.filter((v) => v.servicioId === visita.servicioId);
  if (delServicio.length <= 1) return true;
  const atendidaId = atenciones[visita.servicioId]?.visitaId;
  if (delServicio.some((v) => v.id === atendidaId)) return visita.id === atendidaId;
  return estados[visita.id] === 'EN_CURSO' || estados[visita.id] === 'CERRADA';
}

/** Servicios con un borrador abierto del técnico (los de otro técnico en el mismo teléfono no cuentan). */
function serviciosEnCursoDe(tecnicoId: string | null): Set<string> {
  const { borrador, borradores } = useBorradorStore.getState();
  const ids = new Set<string>();
  for (const b of [...borradores, ...(borrador ? [borrador] : [])]) {
    if (!b.bloqueada && (!b.usuarioId || !tecnicoId || b.usuarioId === tecnicoId)) ids.add(b.servicioId);
  }
  return ids;
}

/** Fecha de hoy en la hora del celular (AAAA-MM-DD); toISOString daría el día siguiente por la tarde en Perú. */
export function fechaLocalHoy(ahora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${ahora.getFullYear()}-${p(ahora.getMonth() + 1)}-${p(ahora.getDate())}`;
}

/** De dónde sale la agenda: el servidor y la copia local para cuando no hay conexión. */
export interface FuenteAgenda {
  obtener: (fecha: string) => Promise<AgendaResponse>;
  cache: {
    guardar: (usuarioId: string, agenda: AgendaResponse) => Promise<void>;
    obtener: (usuarioId: string, fecha: string) => Promise<AgendaResponse | null>;
  };
}

/** De dónde salen las sedes: el servidor y la copia local para cuando no hay conexión. */
export interface FuenteSedes {
  obtener: () => Promise<SedesActivasResponse>;
  cache: {
    guardar: (sedes: SedesActivasResponse) => Promise<void>;
    obtener: () => Promise<SedesActivasResponse | null>;
  };
}

/**
 * Última visita del servicio que se abre en sede: se pide solo para ese servicio (no con todas las sedes) y se guarda en
 * el teléfono para abrirlo sin señal la próxima vez.
 */
export interface FuenteUltimaVisita {
  obtener: (servicioId: string) => Promise<{ ultimaVisita: UltimaVisitaServicio | null }>;
  cache: {
    guardar: (servicioId: string, ultimaVisita: UltimaVisitaServicio | null) => Promise<void>;
    obtener: (servicioId: string) => Promise<UltimaVisitaServicio | null>;
  };
}

async function ultimaVisitaDelServicio(
  servicio: ServicioAtencion,
  fuente: FuenteUltimaVisita | undefined,
): Promise<UltimaVisitaServicio | null | undefined> {
  if (!fuente) return servicio.ultimaVisita;
  try {
    const { ultimaVisita } = await fuente.obtener(servicio.servicioId);
    await fuente.cache.guardar(servicio.servicioId, ultimaVisita).catch(() => undefined);
    return ultimaVisita;
  } catch {
    // Sin señal: la copia de la última vez que se abrió; si no, la que traían las sedes guardadas antes.
    return (await fuente.cache.obtener(servicio.servicioId).catch(() => null)) ?? servicio.ultimaVisita;
  }
}

/** De dónde salen los datos de una corrección: lo que el técnico envió y la configuración del servicio (el servidor). */
export interface FuenteCorreccion {
  obtener: (inspeccionId: string) => Promise<DatosCorreccion>;
}

export const MENSAJE_CORRECCION_SIN_CONEXION =
  'Necesita conexión para traer los datos del servicio. Intente de nuevo cuando tenga señal.';
export const MENSAJE_CORRECCION_OTRA_ATENCION =
  'Este servicio tiene otra atención abierta o pendiente de envío en este teléfono. Termínela, envíela o descártela antes de corregir este servicio.';
export const MENSAJE_CORRECCION_YA_FINALIZADA =
  'La corrección de este servicio ya se finalizó y se enviará cuando haya señal.';
export const MENSAJE_CORRECCION_NO_DEVUELTO =
  'Este servicio ya no está devuelto para corregir. Actualice la lista de cerrados.';

/** Por qué no se pudieron traer los datos de la corrección, en palabras del técnico. */
function mensajeDeFalloCorreccion(error: unknown): string {
  if (error instanceof SesionVencidaError) return MENSAJE_SESION_VENCIDA;
  if (error instanceof ApiError && error.statusCode === 409) return MENSAJE_CORRECCION_NO_DEVUELTO;
  return MENSAJE_CORRECCION_SIN_CONEXION;
}

export type MotivoDesactualizado = 'SIN_CONEXION' | 'SERVIDOR' | null;

export interface AgendaState {
  items: ItemAgenda[];
  sedesActivas: SedeActiva[];
  /** true si se muestran las últimas sedes guardadas porque no se pudo consultar al servidor. */
  sedesDesactualizadas: boolean;
  motivoSedesDesactualizadas: MotivoDesactualizado;
  errorSedes: string | null;
  sedeSeleccionada: SedeActiva | null;
  visitaSeleccionada: ItemAgenda | null;
  filtroModo: ModoFiltroAgenda;
  cargando: boolean;
  error: string | null;
  /** true si se muestra la última agenda guardada porque no se pudo consultar al servidor. */
  agendaDesactualizada: boolean;
  motivoAgendaDesactualizada: MotivoDesactualizado;
  /** Servicios que el técnico ya cerró en este celular (esperan envío o ya se enviaron): no se vuelven a abrir como borrador (GAF-115). */
  serviciosCerrados: string[];
  /** Por servicio: qué visita se atiende en este teléfono y cómo va su cierre (para distinguir visitas del mismo servicio). */
  atenciones: Record<string, AtencionServicio>;
  fechaAgenda: string;
  /** Técnico de la sesión para el que se cargó la agenda; dueño de los borradores que abra. */
  tecnicoId: string | null;

  setFiltroModo: (modo: ModoFiltroAgenda) => void;
  seleccionarSede: (sede: SedeActiva | null) => void;
  seleccionarVisita: (visita: ItemAgenda | null) => void;
  cargarAgenda: (tecnicoId: string, fuente: FuenteAgenda) => Promise<void>;
  cargarSedes: (fuente: FuenteSedes) => Promise<void>;
  /**
   * Abre la visita y su borrador. Resuelve a false si la visita no existe o si el
   * borrador no se pudo guardar en disco (la visita no pasa a EN_CURSO).
   */
  marcarServicioCerrado: (servicioId: string) => void;
  refrescarServiciosCerrados: () => Promise<void>;
  iniciarAtencionVisita: (visitaId: string) => Promise<boolean>;
  /** Resuelve a false si el borrador no se pudo guardar en disco. */
  iniciarAtencionEnSede: (sede: SedeActiva, servicio: ServicioAtencion, fuenteUltimaVisita?: FuenteUltimaVisita) => Promise<boolean>;
  /**
   * Reabre como borrador un servicio que el Supervisor devolvió (OBSERVADO) para corregirlo. Lo corregido se envía a
   * la MISMA inspección y, al finalizar, se vuelve a cerrar. El teléfono borra su borrador al finalizar, así que pide al
   * servidor lo que se envió ANTES de tocar nada local: sin señal (o con error) no cambia nada y avisa. Si ya hay un
   * borrador de esta misma corrección con datos, lo continúa tal cual (sin red). Resuelve a false si no se pudo abrir.
   */
  reabrirServicioObservado: (servicio: ResumenServicioTecnico, fuente: FuenteCorreccion) => Promise<boolean>;
  reiniciarEstado: () => void;
}

/** Recuerda qué visita se atiende (null en sede sin visita). Devuelve false si no se pudo guardar en el teléfono. */
async function registrarAtencion(servicioId: string, tecnicoId: string | null, visitaId: string | null): Promise<boolean> {
  try {
    await new EnviosServicioRepository().registrarAtencion(servicioId, { usuarioId: tecnicoId, visitaId });
    return true;
  } catch (error) {
    useBorradorStore.setState({
      errorPersistencia: `${MENSAJE_ERROR_PERSISTENCIA} (${error instanceof Error ? error.message : String(error)})`,
    });
    return false;
  }
}

/** Inicio del día local en ISO (para comparar con las marcas de tiempo guardadas en UTC). */
function inicioDelDiaLocalIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Una copia local bloqueada de una atención de un día anterior no debe impedir abrir la nueva visita del mismo servicio:
 * sus datos ya están en el servidor. (La del mismo día no llega aquí: el servicio figura como cerrado.)
 */
async function liberarCopiaBloqueadaAnterior(servicioId: string, tecnicoId: string | null): Promise<void> {
  if (!tecnicoId) return;
  try {
    const repo = new BorradorRepository();
    const previo = await repo.obtenerPorServicioId(servicioId, tecnicoId);
    if (previo?.bloqueada) await repo.eliminar(servicioId, tecnicoId);
  } catch {
    // Si no se puede leer, iniciarBorrador reporta el fallo de persistencia.
  }
}

export const useAgendaStore = create<AgendaState>((set, get) => ({
  items: [],
  sedesActivas: [],
  sedesDesactualizadas: false,
  motivoSedesDesactualizadas: null,
  errorSedes: null,
  sedeSeleccionada: null,
  visitaSeleccionada: null,
  filtroModo: 'MIS_VISITAS',
  cargando: false,
  error: null,
  agendaDesactualizada: false,
  motivoAgendaDesactualizada: null,
  serviciosCerrados: [],
  atenciones: {},
  fechaAgenda: fechaLocalHoy(),
  tecnicoId: null,

  setFiltroModo: (modo) => set({ filtroModo: modo }),

  seleccionarSede: (sede) => set({ sedeSeleccionada: sede }),

  seleccionarVisita: (visita) => set({ visitaSeleccionada: visita }),

  cargarAgenda: async (tecnicoId: string, fuente: FuenteAgenda) => {
    set({ cargando: true, error: null, tecnicoId });

    try {
      const hoy = fechaLocalHoy();
      let visitas: ItemAgenda[];
      let desactualizada = false;
      let motivoDesactualizada: MotivoDesactualizado = null;
      try {
        const agenda = await fuente.obtener(hoy);
        visitas = agenda.visitas;
        // Guardar la copia local no debe impedir mostrar lo recién recibido.
        await fuente.cache.guardar(tecnicoId, agenda).catch(() => undefined);
      } catch (err) {
        if (err instanceof SesionVencidaError) {
          if (get().tecnicoId === tecnicoId) {
            set({
              cargando: false,
              agendaDesactualizada: false,
              motivoAgendaDesactualizada: null,
              error: err.message,
            });
          }
          return;
        }
        const esSinConexion = err instanceof ErrorDeConexion;
        // Sin conexión o error del servidor: se muestra la última agenda guardada de hoy con el motivo real.
        const guardada = await fuente.cache.obtener(tecnicoId, hoy).catch(() => null);
        if (!guardada) {
          if (get().tecnicoId === tecnicoId) {
            set({
              cargando: false,
              agendaDesactualizada: false,
              motivoAgendaDesactualizada: null,
              error: esSinConexion
                ? 'Sin conexión con el servidor. Verifique su red.'
                : 'No se pudo cargar la agenda del día. Intente de nuevo.',
            });
          }
          return;
        }
        visitas = guardada.visitas;
        desactualizada = true;
        motivoDesactualizada = esSinConexion ? 'SIN_CONEXION' : 'SERVIDOR';
      }

      let borradorActivo = useBorradorStore.getState().borrador;
      if (!borradorActivo || (borradorActivo.usuarioId && borradorActivo.usuarioId !== tecnicoId)) {
        try {
          borradorActivo = await useBorradorStore.getState().restaurarActivoDeUsuario(tecnicoId);
        } catch {
          borradorActivo = null;
        }
      }

      if (get().tecnicoId !== tecnicoId) {
        return;
      }

      const borradoresActivos = useBorradorStore.getState().borradores;
      const idsEnCurso = new Set<string>(
        borradoresActivos
          .filter((b) => !b.bloqueada && (!b.usuarioId || b.usuarioId === tecnicoId))
          .map((b) => b.servicioId),
      );
      if (borradorActivo && !borradorActivo.bloqueada && (!borradorActivo.usuarioId || borradorActivo.usuarioId === tecnicoId)) {
        idsEnCurso.add(borradorActivo.servicioId);
      }

      // Una visita ya atendida (EN_REVISION en el servidor) no vuelve a EN_CURSO por un borrador de otra visita del servicio.
      const visitasConEstado = visitas.map((v) =>
        idsEnCurso.has(v.servicioId) && v.estadoCampo !== 'EN_REVISION'
          ? { ...v, estadoCampo: 'EN_CURSO' as EstadoCampo }
          : v,
      );

      set({
        items: ordenarAgendaPorHora(visitasConEstado),
        fechaAgenda: hoy,
        agendaDesactualizada: desactualizada,
        motivoAgendaDesactualizada: motivoDesactualizada,
        cargando: false,
        error: null,
      });
    } catch {
      set({
        cargando: false,
        error: 'No se pudo cargar la agenda del día',
      });
    }
  },

  cargarSedes: async (fuente: FuenteSedes) => {
    try {
      const recibidas = await fuente.obtener();
      await fuente.cache.guardar(recibidas).catch(() => undefined);
      set({
        sedesActivas: recibidas.sedes.map(aSedeActiva),
        sedesDesactualizadas: false,
        motivoSedesDesactualizadas: null,
        errorSedes: null,
      });
    } catch (err) {
      if (err instanceof SesionVencidaError) {
        set({ sedesDesactualizadas: false, motivoSedesDesactualizadas: null, errorSedes: err.message });
        return;
      }
      const esSinConexion = err instanceof ErrorDeConexion;
      // Sin conexión o error del servidor: se usa la última lista guardada con el motivo real.
      const guardadas = await fuente.cache.obtener().catch(() => null);
      if (guardadas) {
        set({
          sedesActivas: guardadas.sedes.map(aSedeActiva),
          sedesDesactualizadas: true,
          motivoSedesDesactualizadas: esSinConexion ? 'SIN_CONEXION' : 'SERVIDOR',
          errorSedes: null,
        });
      } else {
        set({
          sedesActivas: [],
          sedesDesactualizadas: false,
          motivoSedesDesactualizadas: null,
          errorSedes: esSinConexion
            ? 'Sin conexión con el servidor. Verifique su red.'
            : 'No se pudieron cargar las sedes. Intente de nuevo.',
        });
      }
    }
  },

  marcarServicioCerrado: (servicioId: string) => {
    if (get().serviciosCerrados.includes(servicioId)) return;
    set((estado) => ({ serviciosCerrados: [...estado.serviciosCerrados, servicioId] }));
  },

  refrescarServiciosCerrados: async () => {
    const tecnicoId = get().tecnicoId;
    // Sin técnico no se sabe de quién es la cola: contar con un técnico vacío daría cero pendientes.
    if (!tecnicoId) return;
    // Un servicio contratado activo se atiende en cada visita: solo bloquea la MISMA atención (lo que espera envío o
    // lo cerrado hoy). Lo cerrado en un día anterior vuelve a poder atenderse (una inspección por visita, no por contrato).
    const inicioDia = inicioDelDiaLocalIso();
    const cerrados = new Set<string>();
    let atenciones: Record<string, AtencionServicio> = get().atenciones;
    try {
      // Cerrados que aún esperan envío: están en la cola de salida.
      const outbox = new OutboxQueue(undefined, tecnicoId);
      const envios = new EnviosServicioRepository(undefined, tecnicoId);
      await outbox.inicializar();
      for (const registro of outbox.obtenerPendientes()) {
        const tipo = registro.operacion.tipo;
        if (tipo === 'REGISTRO_SERVICIO_DRT' || tipo === 'REGISTRO_SERVICIO_CAMPO') {
          cerrados.add(registro.operacion.agregadoId);
        }
      }
      // Finalizados en este celular: esperan el cierre en el servidor o el servidor lo confirmó hoy.
      for (const servicioId of await envios.listarCerradosEnTelefono(inicioDia)) {
        cerrados.add(servicioId);
      }
      const ids = new Set<string>([
        ...get().items.map((v) => v.servicioId),
        ...get().sedesActivas.flatMap((s) => s.servicios.map((x) => x.servicioId)),
      ]);
      // Qué visita se atiende de cada servicio: distingue dos visitas del mismo servicio el mismo día.
      const leidas: Record<string, AtencionServicio> = {};
      for (const envio of await envios.listar()) {
        if (ids.has(envio.servicioId)) {
          leidas[envio.servicioId] = {
            visitaId: envio.visitaId,
            cierre: envio.cierre,
            ...(envio.avisoCierre ? { aviso: envio.avisoCierre } : {}),
          };
        }
      }
      atenciones = leidas;
      // Cerrados hoy que ya se enviaron: su borrador quedó bloqueado al confirmarlos el servidor.
      if (tecnicoId) {
        const repo = new BorradorRepository();
        for (const id of ids) {
          const borrador = await repo.obtenerPorServicioId(id, tecnicoId).catch(() => null);
          if (borrador?.bloqueada && (borrador.actualizadoEn ?? '') >= inicioDia) cerrados.add(id);
        }
      }
    } catch {
      // Sin acceso al almacenamiento: se conserva lo ya sabido en esta sesión.
      get().serviciosCerrados.forEach((id) => cerrados.add(id));
    }
    if (get().tecnicoId === tecnicoId) set({ serviciosCerrados: [...cerrados], atenciones });
  },

  iniciarAtencionVisita: async (visitaId: string): Promise<boolean> => {
    const visita = get().items.find((v) => v.id === visitaId);
    if (!visita) return false;
    // La visita ya se atendió (su inspección está cerrada o en revisión): no se vuelve a iniciar.
    if (visita.estadoCampo === 'EN_REVISION') return false;
    // Otra visita del mismo servicio se atiende o espera su envío (el borrador es uno por servicio), o esta ya se cerró.
    const estado = estadosVisitasAgenda(get().items, {
      serviciosEnCurso: serviciosEnCursoDe(get().tecnicoId),
      serviciosCerrados: get().serviciosCerrados,
      atenciones: get().atenciones,
    })[visita.id];
    if (estado === 'EN_ESPERA' || estado === 'CERRADA') return false;

    const tieneConfigServicio =
      visita.tipoServicio !== undefined ||
      visita.requiereCertificado !== undefined ||
      visita.insumosAutorizados !== undefined ||
      visita.dosisReferencial !== undefined ||
      visita.equiposAutorizados !== undefined ||
      visita.contactoSede !== undefined ||
      visita.ultimaVisita !== undefined ||
      visita.areaTratarM2 != null;

    await liberarCopiaBloqueadaAnterior(visita.servicioId, get().tecnicoId);
    // La inspección del servidor se crea ligada a esta visita (GET/POST con visitaId) al sincronizar.
    if (!(await registrarAtencion(visita.servicioId, get().tecnicoId, visita.id))) return false;

    // Una sola escritura, esperada: las notas de la visita solo se usan si el borrador
    // es nuevo. Si ya existía (visita reabierta), se conservan las notas del técnico.
    const guardado = await useBorradorStore.getState().iniciarBorrador(
      visita.servicioId,
      {
        usuarioId: get().tecnicoId ?? undefined,
        clienteRazonSocial: visita.clienteRazonSocial,
        sedeNombre: visita.sedeNombre,
        numeroOrden: visita.numeroOrden,
        servicioTipo: visita.servicioTipo,
        configServicio: tieneConfigServicio
          ? {
              proyectoId: visita.proyectoId,
              ...(visita.sedeDireccion ? { sedeDireccion: visita.sedeDireccion } : {}),
              tipoServicio: visita.tipoServicio,
              requiereCertificado: visita.requiereCertificado,
              insumosAutorizados: visita.insumosAutorizados,
              dosisReferencial: visita.dosisReferencial,
              equiposAutorizados: visita.equiposAutorizados,
              ...(visita.contactoSede !== undefined ? { contactoSede: visita.contactoSede } : {}),
              ...(visita.ultimaVisita !== undefined ? { ultimaVisita: visita.ultimaVisita } : {}),
              ...(visita.areaTratarM2 != null ? { areaTratarM2: visita.areaTratarM2 } : {}),
            }
          : visita.proyectoId
            ? { proyectoId: visita.proyectoId, ...(visita.sedeDireccion ? { sedeDireccion: visita.sedeDireccion } : {}) }
            : undefined,
      },
      visita.observaciones ?? '',
    );
    if (!guardado) return false;

    set((state) => ({
      items: state.items.map((v) =>
        v.id === visitaId ? { ...v, estadoCampo: 'EN_CURSO' as EstadoCampo } : v,
      ),
      visitaSeleccionada: { ...visita, estadoCampo: 'EN_CURSO' },
      sedeSeleccionada: null,
      // Una atención nueva tras un cierre ya confirmado deja de figurar cerrada.
      serviciosCerrados: state.serviciosCerrados.filter((id) => id !== visita.servicioId),
      atenciones: { ...state.atenciones, [visita.servicioId]: { visitaId: visita.id, cierre: 'SIN_SOLICITAR' } },
    }));

    return true;
  },

  iniciarAtencionEnSede: async (sede: SedeActiva, servicio: ServicioAtencion, fuenteUltimaVisita?: FuenteUltimaVisita): Promise<boolean> => {
    if (get().serviciosCerrados.includes(servicio.servicioId)) return false;
    const ultimaVisita = await ultimaVisitaDelServicio(servicio, fuenteUltimaVisita);
    await liberarCopiaBloqueadaAnterior(servicio.servicioId, get().tecnicoId);
    // Atención en sede sin visita programada: la inspección se crea solo con el servicio.
    if (!(await registrarAtencion(servicio.servicioId, get().tecnicoId, null))) return false;
    // El servicio es uno real de la sede: así lo registrado se puede sincronizar con el servidor.
    const guardado = await useBorradorStore.getState().iniciarBorrador(servicio.servicioId, {
      usuarioId: get().tecnicoId ?? undefined,
      clienteRazonSocial: sede.clienteRazonSocial,
      sedeNombre: sede.nombre,
      numeroOrden: 'CONTINGENCIA',
      servicioTipo: servicio.tipoServicio,
      configServicio: {
        proyectoId: sede.id,
        ...(sede.direccionSede ? { sedeDireccion: sede.direccionSede } : {}),
        tipoServicio: servicio.tipoServicio,
        requiereCertificado: servicio.requiereCertificado,
        insumosAutorizados: servicio.insumosAutorizados,
        dosisReferencial: servicio.dosisReferencial,
        equiposAutorizados: servicio.equiposAutorizados,
        ...(sede.contactoSede !== undefined ? { contactoSede: sede.contactoSede } : {}),
        ...(ultimaVisita !== undefined ? { ultimaVisita } : {}),
        ...(servicio.areaTratarM2 != null ? { areaTratarM2: servicio.areaTratarM2 } : {}),
      },
    });
    if (!guardado) return false;

    set((state) => ({
      sedeSeleccionada: sede,
      visitaSeleccionada: null,
      atenciones: { ...state.atenciones, [servicio.servicioId]: { visitaId: null, cierre: 'SIN_SOLICITAR' } },
    }));
    return true;
  },

  reabrirServicioObservado: async (servicio: ResumenServicioTecnico, fuente: FuenteCorreccion): Promise<boolean> => {
    if (servicio.estado !== 'OBSERVADO') return false;
    const tecnicoId = get().tecnicoId;
    if (!tecnicoId) return false;
    const avisar = (mensaje: string) => useBorradorStore.setState({ errorPersistencia: mensaje });
    const metadata = {
      usuarioId: tecnicoId,
      clienteRazonSocial: servicio.clienteRazonSocial,
      sedeNombre: servicio.sedeNombre,
      numeroOrden: servicio.codigoInspeccion,
      servicioTipo: servicio.servicioTipo,
    };

    let previo: BorradorInspeccion | null;
    let envio: EnvioServicio | null;
    try {
      previo = await new BorradorRepository().obtenerPorServicioId(servicio.servicioId, tecnicoId);
      envio = await new EnviosServicioRepository(undefined, tecnicoId).obtener(servicio.servicioId);
    } catch (error) {
      avisar(`${MENSAJE_ERROR_PERSISTENCIA} (${error instanceof Error ? error.message : String(error)})`);
      return false;
    }

    const esDeEstaCorreccion = envio?.inspeccionId === servicio.id;
    const abierto = previo !== null && !previo.bloqueada;
    const esperandoEnvio = envio?.cierre === 'PENDIENTE' || envio?.cierre === 'ESPERANDO_SECCIONES' || envio?.cierre === 'RECHAZADO';
    const trabajoLocal = previo?.datosCampo !== undefined || previo?.datosDrt !== undefined;

    // Una corrección a medias de esta misma inspección se continúa tal cual: sin red y sin pisar lo avanzado.
    // (Sin configuración del servicio es una copia dejada por un error anterior: se vuelve a armar abajo.)
    const continuar = esDeEstaCorreccion && abierto && trabajoLocal && previo?.configServicio !== undefined &&
      envio?.cierre !== 'PENDIENTE' && envio?.cierre !== 'RECHAZADO';
    if (!continuar) {
      if (esDeEstaCorreccion && esperandoEnvio) {
        avisar(MENSAJE_CORRECCION_YA_FINALIZADA);
        return false;
      }
      // Otra atención de este mismo servicio (abierta o pendiente de envío) no se pisa.
      if (!esDeEstaCorreccion && (abierto || esperandoEnvio)) {
        avisar(MENSAJE_CORRECCION_OTRA_ATENCION);
        return false;
      }
    }

    if (continuar) {
      if (!(await useBorradorStore.getState().iniciarBorrador(servicio.servicioId, metadata))) return false;
    } else {
      // Los datos se piden ANTES de tocar nada local: sin señal no se borra ni cambia nada.
      let datos: DatosCorreccion;
      try {
        datos = await fuente.obtener(servicio.id);
      } catch (error) {
        avisar(mensajeDeFalloCorreccion(error));
        return false;
      }
      const { configServicio, formulario, acta } = construirCorreccion(datos, servicio);
      const guardado = await useBorradorStore.getState().reabrirParaCorreccion({
        servicioId: servicio.servicioId,
        inspeccionId: servicio.id,
        ...metadata,
        configServicio,
        ...(formulario ? { datosCampo: formulario } : {}),
        ...(acta ? { datosDrt: acta } : {}),
      });
      if (!guardado) return false;
    }

    set((estado) => ({
      serviciosCerrados: estado.serviciosCerrados.filter((id) => id !== servicio.servicioId),
      visitaSeleccionada: null,
      sedeSeleccionada: null,
    }));
    return true;
  },

  reiniciarEstado: () => {
    set({
      items: [],
      sedesActivas: [],
      sedesDesactualizadas: false,
      motivoSedesDesactualizadas: null,
      errorSedes: null,
      sedeSeleccionada: null,
      visitaSeleccionada: null,
      filtroModo: 'MIS_VISITAS',
      cargando: false,
      error: null,
      agendaDesactualizada: false,
      motivoAgendaDesactualizada: null,
      serviciosCerrados: [],
      atenciones: {},
      tecnicoId: null,
    });
  },
}));

export type FiltroEstadoCerrado = 'TODOS' | 'OBSERVADO' | 'ENVIADO_A_REVISION' | 'APROBADO';

function normalizarBusquedaCerrado(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Filtra y ordena la lista de servicios cerrados para el técnico:
 * - Permite filtrar por estado (`EN_REVISION` agrupa `ENVIADO_A_REVISION` y `CERRADO`).
 * - Permite buscar sin distinguir mayúsculas ni tildes por cliente, sede, código, tipo, fecha u observación.
 * - Siempre muestra los `OBSERVADO` primero, conservando el orden relativo dentro de cada grupo.
 */
export function filtrarYOrdenarCerrados(
  lista: readonly ResumenServicioTecnico[],
  filtroEstado: FiltroEstadoCerrado,
  busqueda: string,
): ResumenServicioTecnico[] {
  const termino = normalizarBusquedaCerrado(busqueda);
  const filtrados = lista.filter((s) => {
    if (filtroEstado === 'OBSERVADO' && s.estado !== 'OBSERVADO') return false;
    if (
      filtroEstado === 'ENVIADO_A_REVISION' &&
      s.estado !== 'ENVIADO_A_REVISION' &&
      s.estado !== 'CERRADO'
    ) {
      return false;
    }
    if (filtroEstado === 'APROBADO' && s.estado !== 'APROBADO') return false;

    if (!termino) return true;
    const pajar = normalizarBusquedaCerrado(
      [
        s.clienteRazonSocial,
        s.sedeNombre,
        s.codigoInspeccion,
        s.servicioTipo,
        s.fechaEjecucion,
        s.observacion?.motivo,
      ]
        .filter(Boolean)
        .join(' '),
    );
    return pajar.includes(termino);
  });

  const observados = filtrados.filter((s) => s.estado === 'OBSERVADO');
  const resto = filtrados.filter((s) => s.estado !== 'OBSERVADO');
  return [...observados, ...resto];
}
