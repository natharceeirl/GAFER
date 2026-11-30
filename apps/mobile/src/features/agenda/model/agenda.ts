import { create } from 'zustand';
import { AgendaResponse, VisitaProgramada, EstadoCampo, TipoServicio } from '@gafer/contracts';
import { useBorradorStore } from '../../operaciones/model/use-borrador-store';
import {
  EquipoCatalogoItem,
  EQUIPOS_CATALOGO_SEMILLA,
  INSUMOS_CATALOGO_SEMILLA,
  InsumoServicioConfig,
} from '../../operaciones/model/formulario-campo';
import { generarUuid } from '../../../shared/utils/uuid';

export type ModoFiltroAgenda = 'MIS_VISITAS' | 'TODAS' | 'DISPONIBLES';
export type TipoPrioridadVisita = 'ASIGNADA' | 'ABIERTA' | 'OTRO_TECNICO';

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
}

export interface SedeActiva {
  id: string;
  clienteId: string;
  clienteRazonSocial: string;
  nombre: string;
  direccionSede: string;
  distrito: string;
  estado: 'ACTIVO' | 'INACTIVO';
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
  return [...items].sort((a, b) => a.hora.localeCompare(b.hora));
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
 * Filtra la lista de sedes activas por texto de búsqueda (nombre, razón social o distrito).
 */
export function filtrarSedesActivas(
  sedes: SedeActiva[],
  busqueda: string,
): SedeActiva[] {
  const termino = busqueda.trim().toLowerCase();
  if (!termino) {
    return sedes.filter((s) => s.estado === 'ACTIVO');
  }

  return sedes.filter(
    (s) =>
      s.estado === 'ACTIVO' &&
      (s.nombre.toLowerCase().includes(termino) ||
        s.clienteRazonSocial.toLowerCase().includes(termino) ||
        s.distrito.toLowerCase().includes(termino) ||
        s.direccionSede.toLowerCase().includes(termino)),
  );
}

// Catálogo base de sedes y agenda demostrativa para contingencias y trabajo offline (§8.2)
export const SEDES_ACTIVAS_SEMILLA: SedeActiva[] = [
  {
    id: 'b1a2c3d4-0001-4000-8000-000000000001',
    clienteId: 'c1a2c3d4-0001-4000-8000-000000000001',
    clienteRazonSocial: 'ALICORP S.A.A.',
    nombre: 'PLANTA_CALLAO',
    direccionSede: 'Av. Argentina 4793',
    distrito: 'Carmen de la Legua Reynoso',
    estado: 'ACTIVO',
  },
  {
    id: 'b1a2c3d4-0002-4000-8000-000000000002',
    clienteId: 'c1a2c3d4-0001-4000-8000-000000000001',
    clienteRazonSocial: 'ALICORP S.A.A.',
    nombre: 'CD_LURIN',
    direccionSede: 'Km 38.5 Panamericana Sur',
    distrito: 'Lurín',
    estado: 'ACTIVO',
  },
  {
    id: 'b1a2c3d4-0003-4000-8000-000000000003',
    clienteId: 'c1a2c3d4-0002-4000-8000-000000000002',
    clienteRazonSocial: 'GRUPO GLORIA S.A.',
    nombre: 'PLANTA_HUACHIPA',
    direccionSede: 'Autopista Ramiro Prialé Km 8.5',
    distrito: 'Lurigancho',
    estado: 'ACTIVO',
  },
  {
    id: 'b1a2c3d4-0004-4000-8000-000000000004',
    clienteId: 'c1a2c3d4-0003-4000-8000-000000000003',
    clienteRazonSocial: 'PLAZA VEA / SUPERMERCADOS PERUANOS',
    nombre: 'TIENDA_SAN_BORJA',
    direccionSede: 'Av. Javier Prado Este 2050',
    distrito: 'San Borja',
    estado: 'ACTIVO',
  },
  {
    id: 'b1a2c3d4-0005-4000-8000-000000000005',
    clienteId: 'c1a2c3d4-0004-4000-8000-000000000004',
    clienteRazonSocial: 'NESTLE PERU S.A.',
    nombre: 'SEDE_CENTRAL_LIMA',
    direccionSede: 'Av. Los Libertadores 210',
    distrito: 'San Isidro',
    estado: 'ACTIVO',
  },
];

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

export interface AgendaState {
  items: ItemAgenda[];
  sedesActivas: SedeActiva[];
  sedeSeleccionada: SedeActiva | null;
  visitaSeleccionada: ItemAgenda | null;
  filtroModo: ModoFiltroAgenda;
  cargando: boolean;
  error: string | null;
  /** true si se muestra la última agenda guardada porque no se pudo consultar al servidor. */
  agendaDesactualizada: boolean;
  fechaAgenda: string;
  /** Técnico de la sesión para el que se cargó la agenda; dueño de los borradores que abra. */
  tecnicoId: string | null;

  setFiltroModo: (modo: ModoFiltroAgenda) => void;
  seleccionarSede: (sede: SedeActiva | null) => void;
  seleccionarVisita: (visita: ItemAgenda | null) => void;
  cargarAgenda: (tecnicoId: string, fuente: FuenteAgenda) => Promise<void>;
  /**
   * Abre la visita y su borrador. Resuelve a false si la visita no existe o si el
   * borrador no se pudo guardar en disco (la visita no pasa a EN_CURSO).
   */
  iniciarAtencionVisita: (visitaId: string) => Promise<boolean>;
  /** Resuelve a false si el borrador no se pudo guardar en disco. */
  iniciarAtencionEnSede: (sede: SedeActiva, servicioId?: string) => Promise<boolean>;
  reiniciarEstado: () => void;
}

export const useAgendaStore = create<AgendaState>((set, get) => ({
  items: [],
  sedesActivas: SEDES_ACTIVAS_SEMILLA,
  sedeSeleccionada: null,
  visitaSeleccionada: null,
  filtroModo: 'MIS_VISITAS',
  cargando: false,
  error: null,
  agendaDesactualizada: false,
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
      try {
        const agenda = await fuente.obtener(hoy);
        visitas = agenda.visitas;
        // Guardar la copia local no debe impedir mostrar lo recién recibido.
        await fuente.cache.guardar(tecnicoId, agenda).catch(() => undefined);
      } catch {
        // Sin conexión o servidor caído: se muestra la última agenda guardada de hoy.
        const guardada = await fuente.cache.obtener(tecnicoId, hoy).catch(() => null);
        if (!guardada) {
          if (get().tecnicoId === tecnicoId) set({ cargando: false, error: 'No se pudo cargar la agenda del día. Verifique su conexión.' });
          return;
        }
        visitas = guardada.visitas;
        desactualizada = true;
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

      const visitasConEstado = visitas.map((v) =>
        borradorActivo &&
        (!borradorActivo.usuarioId || borradorActivo.usuarioId === tecnicoId) &&
        v.servicioId === borradorActivo.servicioId
          ? { ...v, estadoCampo: 'EN_CURSO' as EstadoCampo }
          : v,
      );

      set({
        items: ordenarAgendaPorHora(visitasConEstado),
        fechaAgenda: hoy,
        agendaDesactualizada: desactualizada,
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

  iniciarAtencionVisita: async (visitaId: string): Promise<boolean> => {
    const visita = get().items.find((v) => v.id === visitaId);
    if (!visita) return false;

    const tieneConfigServicio =
      visita.tipoServicio !== undefined ||
      visita.requiereCertificado !== undefined ||
      visita.insumosAutorizados !== undefined ||
      visita.dosisReferencial !== undefined ||
      visita.equiposAutorizados !== undefined;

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
              tipoServicio: visita.tipoServicio,
              requiereCertificado: visita.requiereCertificado,
              insumosAutorizados: visita.insumosAutorizados,
              dosisReferencial: visita.dosisReferencial,
              equiposAutorizados: visita.equiposAutorizados,
            }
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
    }));

    return true;
  },

  iniciarAtencionEnSede: async (sede: SedeActiva, servicioId?: string): Promise<boolean> => {
    const idServicio = servicioId || generarUuid();
    const guardado = await useBorradorStore.getState().iniciarBorrador(idServicio, {
      usuarioId: get().tecnicoId ?? undefined,
      clienteRazonSocial: sede.clienteRazonSocial,
      sedeNombre: sede.nombre,
      numeroOrden: 'CONTINGENCIA',
      servicioTipo: 'ATENCIÓN EN SEDE ACTIVA',
      configServicio: {
        requiereCertificado: false,
      },
    });
    if (!guardado) return false;

    set({ sedeSeleccionada: sede });
    return true;
  },

  reiniciarEstado: () => {
    set({
      items: [],
      sedeSeleccionada: null,
      visitaSeleccionada: null,
      filtroModo: 'MIS_VISITAS',
      cargando: false,
      error: null,
      agendaDesactualizada: false,
      tecnicoId: null,
    });
  },
}));
