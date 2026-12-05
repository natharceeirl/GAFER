import { Inspeccion } from '../inspeccion';

export interface InspeccionRepository {
  /** `contexto`: transacción abierta (opaca) en la que guardar, p. ej. la del cierre con su informe. */
  guardar(inspeccion: Inspeccion, contexto?: unknown): Promise<void>;
  buscarPorId(id: string): Promise<Inspeccion | null>;
  /**
   * Inspección abierta (BORRADOR) del servicio, o `null`. En servicios recurrentes las inspecciones cerradas de
   * visitas anteriores no cuentan: la visita siguiente abre su propio borrador.
   */
  buscarAbiertaPorServicio(servicioId: string): Promise<Inspeccion | null>;
  /** Inspección (abierta o cerrada) de una visita del servicio, la más reciente; `null` si la visita no tiene. */
  buscarPorVisita(servicioId: string, visitaId: string): Promise<Inspeccion | null>;
  /** Vincula una inspección abierta y aún sin visita a la visita indicada. */
  vincularVisita(inspeccionId: string, visitaId: string): Promise<void>;
  /** ¿La visita existe y pertenece al servicio? */
  visitaEsDelServicio(visitaId: string, servicioId: string): Promise<boolean>;
  /** Titular y origen de una visita (para decidir qué técnico puede atenderla); `null` si no existe. */
  asignacionDeVisita(visitaId: string): Promise<AsignacionVisita | null>;
  /** ¿El servicio está activo? Solo un servicio activo admite una atención en sede sin visita (GAF-114). */
  servicioActivo(servicioId: string): Promise<boolean>;
  listarPorTecnico(tecnicoId: string): Promise<Inspeccion[]>;
  /** Suma un técnico a los participantes de una inspección en borrador, sin duplicarlo (operación atómica). */
  agregarParticipante(inspeccionId: string, tecnico: { id: string; nombre: string }): Promise<void>;
  listarTodas?(): Promise<Inspeccion[]>;
}

export interface AsignacionVisita {
  titularId: string | null;
  origen: 'PROGRAMADA' | 'ATENCION_EN_SEDE';
}

export const INSPECCION_REPOSITORY = Symbol('INSPECCION_REPOSITORY');
