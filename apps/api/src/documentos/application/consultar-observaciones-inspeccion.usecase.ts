import { Inject, Injectable } from '@nestjs/common';
import type { ObservacionInspeccion } from '@gafer/contracts';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';

/**
 * GAF-48: lo que el técnico necesita saber de una inspección devuelta: por qué se observó su informe, cuándo y quién.
 * Solo aparecen las inspecciones cuyo documento sigue OBSERVADO; al reenviarse a revisión la observación deja de
 * estar vigente (sigue en el historial del documento).
 */
@Injectable()
export class ConsultarObservacionesInspeccionUseCase {
  constructor(@Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository) {}

  async ejecutar(inspeccionIds: string[]): Promise<Map<string, ObservacionInspeccion>> {
    const resultado = new Map<string, ObservacionInspeccion>();
    if (inspeccionIds.length === 0) return resultado;
    for (const o of await this.repo.observacionesVigentes(inspeccionIds)) {
      resultado.set(o.inspeccionId, {
        motivo: o.motivo,
        fecha: o.fecha,
        autor: { usuario: o.actorUsuario, rol: o.actorRol },
        documentoId: o.documentoId,
        documentoCodigo: o.documentoCodigo,
      });
    }
    return resultado;
  }

  /** Puerto de Operaciones (OBSERVACION_INSPECCION). */
  observacionesDe(inspeccionIds: string[]): Promise<Map<string, ObservacionInspeccion>> {
    return this.ejecutar(inspeccionIds);
  }
}
