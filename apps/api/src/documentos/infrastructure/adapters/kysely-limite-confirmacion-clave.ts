import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { KyselyIntentosLoginRepository } from '../../../auth/infrastructure/adapters/kysely-intentos-login.repository';
import { KYSELY_DATABASE } from '../../../database/database.module';
import type { GaferDatabase } from '../../../database/types';
import { AuditoriaService } from '../../../shared/auditoria/auditoria.service';
import type { ActorDocumento } from '../../domain/documento';
import type { LimiteConfirmacionClave } from '../../domain/ports/limite-confirmacion-clave.port';

export const ACCION_CONFIRMACION_FALLIDA = 'CONFIRMAR_CLAVE_FALLIDA';
export const ACCION_BLOQUEAR_CONFIRMACION = 'BLOQUEAR_CONFIRMACION_CLAVE';

/**
 * Reutiliza los contadores y la política del bloqueo de inicio de sesión (024/025: 5 fallos, 15 minutos, filas que
 * caducan a las 24 horas) con una clave propia por usuario: los fallos al confirmar no bloquean el inicio de sesión ni
 * un inicio de sesión correcto reinicia las confirmaciones.
 */
export function claveContador(usuarioId: string): string {
  return `CONFIRMACION_SUPERVISOR:${usuarioId}`;
}

@Injectable()
export class KyselyLimiteConfirmacionClave implements LimiteConfirmacionClave {
  private readonly intentos: KyselyIntentosLoginRepository;

  constructor(
    @Inject(KYSELY_DATABASE) db: Kysely<GaferDatabase>,
    // El worker arma este módulo sin la auditoría: allí no se corrige contenido.
    @Optional() private readonly auditoria?: AuditoriaService,
  ) {
    this.intentos = new KyselyIntentosLoginRepository(db);
  }

  bloqueadoHasta(usuarioId: string): Promise<Date | null> {
    return this.intentos.buscarBloqueo(claveContador(usuarioId));
  }

  async registrar(actor: ActorDocumento & { id: string }, correcta: boolean, documentoId: string): Promise<Date | null> {
    const { bloqueadoHasta, bloqueoNuevo } = await this.intentos.registrarIntento(claveContador(actor.id), correcta);
    if (!correcta) await this.auditar(ACCION_CONFIRMACION_FALLIDA, actor, documentoId, { bloqueadoHasta });
    if (bloqueoNuevo) await this.auditar(ACCION_BLOQUEAR_CONFIRMACION, actor, documentoId, { bloqueadoHasta });
    return bloqueadoHasta;
  }

  private async auditar(accion: string, actor: ActorDocumento, documentoId: string, payloadNuevo: Record<string, unknown>) {
    await this.auditoria?.registrarEvento({
      actorId: actor.id,
      actorUsuario: actor.usuario,
      actorRol: actor.rol,
      modulo: 'DOCUMENTOS',
      accion,
      entidad: 'documento',
      entidadId: documentoId,
      payloadNuevo,
      detalles: { motivo: 'Confirmación de contraseña de Supervisor al corregir el contenido del informe' },
    });
  }
}
