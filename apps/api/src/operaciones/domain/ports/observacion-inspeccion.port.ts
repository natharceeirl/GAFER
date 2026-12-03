import type { ObservacionInspeccion } from '@gafer/contracts';

/**
 * Documentos: por qué el Supervisor devolvió una inspección al técnico (GAF-48). Lo implementa el módulo de
 * Documentos, que guarda el historial del informe. Solo devuelve las inspecciones cuyo informe sigue OBSERVADO.
 */
export interface ObservacionInspeccionPort {
  observacionesDe(inspeccionIds: string[]): Promise<Map<string, ObservacionInspeccion>>;
}

export const OBSERVACION_INSPECCION = Symbol('OBSERVACION_INSPECCION');
