import type { ActorDocumento } from '../documento';

export const LIMITE_CONFIRMACION_CLAVE = Symbol('LIMITE_CONFIRMACION_CLAVE');

/**
 * Límite de confirmaciones de contraseña del Supervisor al guardar correcciones (spec §12): misma política que el
 * inicio de sesión (5 fallos seguidos bloquean 15 minutos), con su propio contador por usuario.
 */
export interface LimiteConfirmacionClave {
  /** Hasta cuándo el usuario no puede confirmar; `null` si no está bloqueado. */
  bloqueadoHasta(usuarioId: string): Promise<Date | null>;
  /**
   * Registra el resultado de una confirmación. Un fallo queda en la auditoría (y el bloqueo nuevo, si lo provoca); un
   * acierto reinicia el contador. Devuelve hasta cuándo queda bloqueado el usuario.
   */
  registrar(actor: ActorDocumento & { id: string }, correcta: boolean, documentoId: string): Promise<Date | null>;
}
