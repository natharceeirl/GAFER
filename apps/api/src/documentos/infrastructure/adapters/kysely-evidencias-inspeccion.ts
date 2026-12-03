import { Inject, Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { KYSELY_DATABASE } from '../../../database/database.module';
import { GaferDatabase } from '../../../database/types';
import { EvidenciaRegistrada, EvidenciasInspeccionPort } from '../../domain/ports/evidencias-inspeccion.port';

@Injectable()
export class KyselyEvidenciasInspeccion implements EvidenciasInspeccionPort {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  async listar(inspeccionId: string): Promise<EvidenciaRegistrada[]> {
    const filas = await this.db
      .selectFrom('inspecciones_evidencias')
      .select(['id', 'tipo', 'storage_key', 'capturada_en', 'recibida_en'])
      .where('inspeccion_id', '=', inspeccionId)
      .orderBy('capturada_en')
      .orderBy('id')
      .execute();
    return filas.map((f) => ({
      id: f.id,
      tipo: f.tipo,
      storageKey: f.storage_key,
      capturadaEn: new Date(f.capturada_en).toISOString(),
      recibidaEn: f.recibida_en ? new Date(f.recibida_en).toISOString() : null,
    }));
  }

  async marcarRecibidas(ids: string[]): Promise<string> {
    const ahora = new Date();
    if (ids.length > 0) {
      // Solo las pendientes: una evidencia recibida conserva la fecha en que se comprobó la primera vez.
      await this.db
        .updateTable('inspecciones_evidencias')
        .set({ recibida_en: ahora })
        .where('id', 'in', ids)
        .where('recibida_en', 'is', null)
        .execute();
    }
    return ahora.toISOString();
  }
}
