import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { EstadoMapaSync } from '@gafer/contracts';
import { ActorMapa, PermisoMapaError } from '../domain/registro-visita';
import { MAPA_SYNC_REPOSITORY, MapaSyncRepository } from '../domain/ports/mapa-sync.repository';

/** Cómo quedó en el mapa lo sincronizado de una inspección, con los motivos si quedó pendiente (GAF-62). */
@Injectable()
export class ObtenerEstadoMapaSyncUseCase {
  constructor(@Inject(MAPA_SYNC_REPOSITORY) private readonly sync: MapaSyncRepository) {}

  async ejecutar(inspeccionId: string, solicitante?: ActorMapa): Promise<EstadoMapaSync> {
    // GAF-104: el técnico solo consulta el estado de las inspecciones en que participa.
    if (solicitante?.cargo === 'TECNICO_OPERADOR' && !(await this.sync.participaEnInspeccion(inspeccionId, solicitante.id))) {
      throw new PermisoMapaError('No participa en esta inspección: no puede consultar su sincronización.');
    }
    const estado = await this.sync.buscarEstado(inspeccionId);
    if (!estado) throw new NotFoundException(`La inspección ${inspeccionId} aún no sincronizó estaciones`);
    return estado;
  }
}
