import { IntentosLogin, minutosDeBloqueo, registrarResultadoLogin } from '../../auth/domain/intentos-login';
import type { ActorDocumento } from '../domain/documento';
import type { LimiteConfirmacionClave, ReservaConfirmacion } from '../domain/ports/limite-confirmacion-clave.port';

/** Para pruebas unitarias: contadores en memoria y fallos y bloqueos registrados en orden. */
export class LimiteConfirmacionClaveMemory implements LimiteConfirmacionClave {
  private readonly intentos = new Map<string, IntentosLogin>();
  readonly fallos: Array<{ actor: ActorDocumento; documentoId: string }> = [];
  readonly bloqueos: Array<{ actor: ActorDocumento; documentoId: string }> = [];

  constructor(private readonly reloj: () => number = Date.now) {}

  /** Para comprobar en las pruebas cómo quedó el contador. */
  async bloqueadoHasta(usuarioId: string): Promise<Date | null> {
    const hasta = this.intentos.get(usuarioId)?.bloqueado_hasta ?? null;
    return minutosDeBloqueo(hasta, this.reloj()) > 0 ? hasta : null;
  }

  async reservar(usuarioId: string): Promise<ReservaConfirmacion> {
    const anterior = this.intentos.get(usuarioId) ?? { fallos: 0, bloqueado_hasta: null };
    const nuevo = registrarResultadoLogin(anterior, false, this.reloj());
    this.intentos.set(usuarioId, nuevo);
    return { permitida: nuevo !== anterior, bloqueadoHasta: nuevo.bloqueado_hasta };
  }

  async resolver(
    actor: ActorDocumento & { id: string },
    correcta: boolean,
    documentoId: string,
    { bloqueadoHasta }: ReservaConfirmacion,
  ): Promise<void> {
    if (correcta) {
      this.intentos.delete(actor.id);
      return;
    }
    this.fallos.push({ actor, documentoId });
    if (bloqueadoHasta) this.bloqueos.push({ actor, documentoId });
  }
}
