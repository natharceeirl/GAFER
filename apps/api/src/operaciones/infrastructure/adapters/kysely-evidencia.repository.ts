import { Injectable } from '@nestjs/common';
import { Kysely } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { EvidenciaInspeccion } from '../../domain/evidencia';
import { EvidenciaRepository } from '../../domain/ports/evidencia.repository';

@Injectable()
export class KyselyEvidenciaRepository implements EvidenciaRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async registrar(evidencia: EvidenciaInspeccion): Promise<void> {
    await this.db
      .insertInto('inspecciones_evidencias')
      .values({
        id: evidencia.id,
        inspeccion_id: evidencia.inspeccionId,
        tipo: evidencia.tipo,
        storage_key: evidencia.storageKey,
        sha256: evidencia.sha256,
        size_bytes: evidencia.sizeBytes,
        mime_type: evidencia.mimeType,
        capturada_en: evidencia.capturadaEn,
        actor_id: evidencia.actorId,
        operation_id: evidencia.operationId,
      })
      // Una evidencia registrada no cambia: reenviar el lote no la toca.
      .onConflict((oc) => oc.column('id').doNothing())
      .execute();
  }
}
