import { EvidenciaInspeccion } from '../evidencia';

/** Evidencias (fotos y firmas) registradas en una inspección. */
export interface EvidenciaRepository {
  /** Idempotente: registrar dos veces la misma evidencia (mismo id) no la duplica ni la cambia. */
  registrar(evidencia: EvidenciaInspeccion): Promise<void>;
}

export const EVIDENCIA_REPOSITORY = Symbol('EVIDENCIA_REPOSITORY');
