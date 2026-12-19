import { createHash } from 'crypto';

const MINUTO_MS = 60_000;
const MAX_FALLOS = 5;
const DURACION_BLOQUEO_MS = 15 * MINUTO_MS;

export interface IntentosLogin {
  fallos: number;
  bloqueado_hasta: Date | null;
}

export interface IntentosLoginRepository {
  buscarBloqueo(usuario: string): Promise<Date | null>;
  registrarIntento(usuario: string, accesoConcedido: boolean): Promise<{
    bloqueadoHasta: Date | null;
    bloqueoNuevo: boolean;
  }>;
}

export const INTENTOS_LOGIN_REPOSITORY = Symbol('INTENTOS_LOGIN_REPOSITORY');

/** El índice tiene tamaño fijo incluso para nombres inexistentes de longitud arbitraria. */
export function hashUsuarioLogin(usuario: string): string {
  return createHash('sha256').update(usuario.trim().toUpperCase()).digest('hex');
}

export function minutosDeBloqueo(hasta: Date | null, ahora = Date.now()): number {
  return hasta ? Math.max(0, Math.ceil((hasta.getTime() - ahora) / MINUTO_MS)) : 0;
}

export function registrarResultadoLogin(
  anterior: IntentosLogin,
  accesoConcedido: boolean,
  ahora: number,
): IntentosLogin {
  if (minutosDeBloqueo(anterior.bloqueado_hasta, ahora)) return anterior;
  if (accesoConcedido) return { fallos: 0, bloqueado_hasta: null };

  const fallos = anterior.bloqueado_hasta ? 1 : anterior.fallos + 1;
  return {
    fallos,
    bloqueado_hasta: fallos === MAX_FALLOS ? new Date(ahora + DURACION_BLOQUEO_MS) : null,
  };
}
