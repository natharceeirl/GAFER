/** Quien cierra la inspección, según la sesión. */
export interface ActorCierre {
  id: string | null;
  usuario: string;
  rol: string;
}

/**
 * Documentos: al cerrar una inspección se emite su informe para revisión (lo implementa el módulo de Documentos).
 * Debe ser idempotente: una inspección tiene a lo sumo un documento.
 */
export interface InformeInspeccionPort {
  emitirParaInspeccionCerrada(
    inspeccionId: string,
    actor: ActorCierre | undefined,
    contexto?: unknown,
  ): Promise<{ id: string; codigo: string | null }>;
  /**
   * ¿El informe de la inspección aún admite completar lo registrado en campo? Sí mientras está cerrado o en revisión;
   * no si no existe, si se aprobó (inmutable), se envió o se anuló.
   */
  admiteDatosTardios?(inspeccionId: string): Promise<boolean>;
}

/** Ejecuta el cierre y la emisión del informe de forma atómica: o se guardan ambos o ninguno. */
export interface TransaccionCierrePort {
  ejecutar<T>(trabajo: (contexto: unknown) => Promise<T>): Promise<T>;
}

export const INFORME_INSPECCION = Symbol('INFORME_INSPECCION');
export const TRANSACCION_CIERRE = Symbol('TRANSACCION_CIERRE');
