import type { ActorDocumento } from '../documento';

export const LIMITE_CONFIRMACION_CLAVE = Symbol('LIMITE_CONFIRMACION_CLAVE');

/**
 * Límite de confirmaciones de contraseña del Supervisor al guardar correcciones (spec §12): misma política que el
 * inicio de sesión (5 fallos seguidos bloquean 15 minutos), con su propio contador por usuario.
 */
export interface LimiteConfirmacionClave {
  /**
   * Reserva un intento ANTES de verificar la contraseña: lo cuenta ya como fallido, en una sola operación atómica. Así,
   * varias solicitudes simultáneas nunca verifican más contraseñas que las que permite el límite.
   */
  reservar(usuarioId: string): Promise<ReservaConfirmacion>;
  /**
   * Cierra el intento reservado. Un fallo queda en la auditoría (y el bloqueo, si lo provocó este intento); un acierto
   * reinicia el contador y levanta el bloqueo que la propia reserva hubiera provocado.
   */
  resolver(
    actor: ActorDocumento & { id: string },
    correcta: boolean,
    documentoId: string,
    reserva: ReservaConfirmacion,
  ): Promise<void>;
}

export interface ReservaConfirmacion {
  /** `false`: el usuario ya estaba bloqueado, la contraseña no se verifica. */
  permitida: boolean;
  /** Hasta cuándo queda bloqueado si la contraseña resulta incorrecta; `null` si aún le quedan intentos. */
  bloqueadoHasta: Date | null;
}
