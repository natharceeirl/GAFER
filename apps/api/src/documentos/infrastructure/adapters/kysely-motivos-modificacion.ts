import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { MotivosModificacionPort } from '../../domain/ports/motivos-modificacion.port';

/** Lee el catálogo de texto "motivos-modificacion" (spec §7.7). */
@Injectable()
export class KyselyMotivosModificacion implements MotivosModificacionPort {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async listar(): Promise<string[]> {
    const fila = await this.db.selectFrom('catalogos_texto').select('items').where('id', '=', 'motivos-modificacion').executeTakeFirst();
    const crudo: unknown = typeof fila?.items === 'string' ? JSON.parse(fila.items) : fila?.items;
    return Array.isArray(crudo) ? crudo.filter((m): m is string => typeof m === 'string') : [];
  }
}
