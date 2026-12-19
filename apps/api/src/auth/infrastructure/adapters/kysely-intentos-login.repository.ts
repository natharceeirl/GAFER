import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import {
  hashUsuarioLogin,
  IntentosLoginRepository,
  registrarResultadoLogin,
} from '../../domain/intentos-login';

const RETENCION_INTENTOS_MS = 24 * 60 * 60_000;
const LOTE_LIMPIEZA = 10;

@Injectable()
export class KyselyIntentosLoginRepository implements IntentosLoginRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async buscarBloqueo(usuario: string): Promise<Date | null> {
    const fila = await this.db.selectFrom('auth_intentos_login')
      .select('bloqueado_hasta')
      .where('usuario_hash', '=', hashUsuarioLogin(usuario))
      .executeTakeFirst();
    return fila?.bloqueado_hasta ?? null;
  }

  async registrarIntento(usuario: string, accesoConcedido: boolean) {
    const usuarioHash = hashUsuarioLogin(usuario);
    return this.db.transaction().execute(async (trx) => {
      // El UPSERT bloquea la fila hasta confirmar y también serializa los primeros intentos.
      const anterior = await trx.insertInto('auth_intentos_login')
        .values({ usuario_hash: usuarioHash })
        .onConflict((oc) => oc.column('usuario_hash').doUpdateSet({ usuario_hash: usuarioHash }))
        .returning(['fallos', 'bloqueado_hasta'])
        .executeTakeFirstOrThrow();
      const ahora = new Date();
      const nuevo = registrarResultadoLogin(anterior, accesoConcedido, ahora.getTime());

      if (nuevo.fallos === 0) {
        await reiniciarIntentosLogin(trx, usuario);
      } else if (nuevo !== anterior) {
        await trx.updateTable('auth_intentos_login')
          .set({ ...nuevo, ultimo_intento_en: ahora })
          .where('usuario_hash', '=', usuarioHash)
          .execute();
        // El intento actual ya se actualizó y las filas ocupadas por otros intentos se saltan.
        await sql`
          DELETE FROM auth_intentos_login
          WHERE usuario_hash IN (
            SELECT usuario_hash FROM auth_intentos_login
            WHERE ultimo_intento_en < ${new Date(ahora.getTime() - RETENCION_INTENTOS_MS)}
              AND (bloqueado_hasta IS NULL OR bloqueado_hasta <= ${ahora})
            ORDER BY ultimo_intento_en
            LIMIT ${LOTE_LIMPIEZA}
            FOR UPDATE SKIP LOCKED
          )
        `.execute(trx);
      }
      return {
        bloqueadoHasta: nuevo.bloqueado_hasta,
        bloqueoNuevo: nuevo !== anterior && nuevo.bloqueado_hasta !== null,
      };
    });
  }
}

export async function reiniciarIntentosLogin(
  db: Kysely<GaferDatabase>,
  ...usuarios: Array<string | null | undefined>
): Promise<void> {
  const hashes = usuarios.flatMap((usuario) => usuario ? [hashUsuarioLogin(usuario)] : []);
  if (hashes.length === 0) return;
  // Se bloquean las filas en el mismo orden incluso al editar dos nombres simultáneamente.
  for (const hash of [...new Set(hashes)].sort()) {
    await db.deleteFrom('auth_intentos_login').where('usuario_hash', '=', hash).execute();
  }
}
