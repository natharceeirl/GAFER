import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { InspeccionDeEvidencia, InspeccionEvidenciaPort } from '../../domain/ports/inspeccion-evidencia.port';

@Injectable()
export class KyselyInspeccionEvidencia implements InspeccionEvidenciaPort {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async buscar(inspeccionId: string): Promise<InspeccionDeEvidencia | null> {
    const fila = await this.db
      .selectFrom('inspecciones')
      .select(['estado', 'tecnicos_participantes'])
      .where('id', '=', inspeccionId)
      .executeTakeFirst();
    if (!fila) return null;
    const tecnicos = (
      typeof fila.tecnicos_participantes === 'string'
        ? JSON.parse(fila.tecnicos_participantes)
        : (fila.tecnicos_participantes ?? [])
    ) as Array<{ id?: unknown }>;
    return {
      estado: fila.estado,
      participantes: tecnicos.map((t) => String(t?.id ?? '')).filter((id) => id !== ''),
    };
  }
}
