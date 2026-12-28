import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { verificarClave } from '../../../auth/domain/clave-hash';
import { KYSELY_DATABASE } from '../../../database/database.module';
import type { GaferDatabase } from '../../../database/types';
import type { VerificadorClaveSupervisor } from '../../domain/ports/verificador-clave-supervisor.port';

@Injectable()
export class KyselyVerificadorClaveSupervisor implements VerificadorClaveSupervisor {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async verificar(usuarioId: string, clave: string): Promise<boolean> {
    const usuario = await this.db.selectFrom('personal')
      .select('clave_hash')
      .where('id', '=', usuarioId)
      .where('estado', '=', 'ACTIVO')
      .where('cargo', '=', 'SUPERVISOR')
      .executeTakeFirst();
    return verificarClave(clave, usuario?.clave_hash);
  }
}
