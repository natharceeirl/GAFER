import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { EstadoMapaSync } from '@gafer/contracts';
import { MAPA_SYNC_REPOSITORY, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';

/** Cómo quedó en el mapa lo sincronizado de una inspección, con los motivos si quedó pendiente (GAF-62). */
@Injectable()
export class ObtenerEstadoMapaSyncUseCase {
  constructor(@Inject(MAPA_SYNC_REPOSITORY) private readonly sync: MapaSyncRepository) {}

  async ejecutar(inspeccionId: string): Promise<EstadoMapaSync> {
    const estado = await this.sync.buscarEstado(inspeccionId);
    if (!estado) throw new NotFoundException(`La inspección ${inspeccionId} aún no sincronizó estaciones`);
    return estado;
  }
}
