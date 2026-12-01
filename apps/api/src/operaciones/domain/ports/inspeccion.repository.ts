import { Inspeccion } from '../inspeccion';

export interface InspeccionRepository {
  guardar(inspeccion: Inspeccion): Promise<void>;
  buscarPorId(id: string): Promise<Inspeccion | null>;
  /**
   * Inspección abierta (BORRADOR) del servicio, o `null`. En servicios recurrentes las inspecciones cerradas de
   * visitas anteriores no cuentan: la visita siguiente abre su propio borrador.
   */
  buscarAbiertaPorServicio(servicioId: string): Promise<Inspeccion | null>;
  listarPorTecnico(tecnicoId: string): Promise<Inspeccion[]>;
  /** Suma un técnico a los participantes de una inspección en borrador, sin duplicarlo (operación atómica). */
  agregarParticipante(inspeccionId: string, tecnico: { id: string; nombre: string }): Promise<void>;
  listarTodas?(): Promise<Inspeccion[]>;
}

export const INSPECCION_REPOSITORY = Symbol('INSPECCION_REPOSITORY');
