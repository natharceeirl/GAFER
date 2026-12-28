import { IntentosLogin, minutosDeBloqueo, registrarResultadoLogin } from '../../auth/domain/intentos-login';
import type { ActorDocumento } from '../domain/documento';
import type { LimiteConfirmacionClave } from '../domain/ports/limite-confirmacion-clave.port';

/** Para pruebas unitarias: contadores en memoria y fallos y bloqueos registrados en orden. */
export class LimiteConfirmacionClaveMemory implements LimiteConfirmacionClave {
  private readonly intentos = new Map<string, IntentosLogin>();
  readonly fallos: Array<{ actor: ActorDocumento; documentoId: string }> = [];
  readonly bloqueos: Array<{ actor: ActorDocumento; documentoId: string }> = [];

  constructor(private readonly reloj: () => number = Date.now) {}

  async bloqueadoHasta(usuarioId: string): Promise<Date | null> {
    const hasta = this.intentos.get(usuarioId)?.bloqueado_hasta ?? null;
    return minutosDeBloqueo(hasta, this.reloj()) > 0 ? hasta : null;
  }

  async registrar(actor: ActorDocumento & { id: string }, correcta: boolean, documentoId: string): Promise<Date | null> {
    const anterior = this.intentos.get(actor.id) ?? { fallos: 0, bloqueado_hasta: null };
    const nuevo = registrarResultadoLogin(anterior, correcta, this.reloj());
    this.intentos.set(actor.id, nuevo);
    if (!correcta) this.fallos.push({ actor, documentoId });
    if (nuevo !== anterior && nuevo.bloqueado_hasta) this.bloqueos.push({ actor, documentoId });
    return this.bloqueadoHasta(actor.id);
  }
}
