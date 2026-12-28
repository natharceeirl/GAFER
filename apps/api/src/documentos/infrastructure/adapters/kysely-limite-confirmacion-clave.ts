import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { KyselyIntentosLoginRepository, reiniciarIntentosLogin } from '../../../auth/infrastructure/adapters/kysely-intentos-login.repository';
import { KYSELY_DATABASE } from '../../../database/database.module';
import type { GaferDatabase } from '../../../database/types';
import { AuditoriaService } from '../../../shared/auditoria/auditoria.service';
import type { ActorDocumento } from '../../domain/documento';
import type { LimiteConfirmacionClave, ReservaConfirmacion } from '../../domain/ports/limite-confirmacion-clave.port';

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
    @Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>,
    // El worker arma este módulo sin la auditoría: allí no se corrige contenido.
    @Optional() private readonly auditoria?: AuditoriaService,
  ) {
    this.intentos = new KyselyIntentosLoginRepository(db);
  }

  async reservar(usuarioId: string): Promise<ReservaConfirmacion> {
    // El UPSERT de `registrarIntento` bloquea la fila del contador: las reservas simultáneas se cuentan una a una.
    const { bloqueadoHasta, bloqueoNuevo } = await this.intentos.registrarIntento(claveContador(usuarioId), false);
    return { permitida: bloqueadoHasta === null || bloqueoNuevo, bloqueadoHasta };
  }

  async resolver(
    actor: ActorDocumento & { id: string },
    correcta: boolean,
    documentoId: string,
    { bloqueadoHasta }: ReservaConfirmacion,
  ): Promise<void> {
    if (correcta) {
      await reiniciarIntentosLogin(this.db, claveContador(actor.id));
      return;
    }
    await this.auditar(ACCION_CONFIRMACION_FALLIDA, actor, documentoId, { bloqueadoHasta });
    if (bloqueadoHasta) await this.auditar(ACCION_BLOQUEAR_CONFIRMACION, actor, documentoId, { bloqueadoHasta });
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
