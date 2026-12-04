import { randomUUID } from 'crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { SolicitarSubidaImagenPlano, SubidaImagenPlano } from '@gafer/contracts';
import { claveImagenPlano } from '../domain/imagen-plano';
import { ALMACEN_IMAGEN_PLANO, AlmacenImagenPlano } from '../domain/ports/almacen-imagen-plano';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';
import { ActorMapa, verificarPermisoDePlano } from '../domain/registro-visita';

/**
 * Primer paso para poner una imagen de fondo al plano: el servidor elige una clave nueva (nunca la de otra imagen)
 * y entrega la URL prefirmada para que el navegador suba el archivo directo al almacenamiento.
 * El tipo y el tamaño declarados ya se validaron con el contrato; el archivo real se valida al confirmarlo.
 */
@Injectable()
export class SolicitarSubidaImagenPlanoUseCase {
  constructor(
    @Inject(MAPA_REPOSITORY) private readonly mapa: MapaRepository,
    @Inject(ALMACEN_IMAGEN_PLANO) private readonly almacen: AlmacenImagenPlano,
  ) {}

  async ejecutar(planoId: string, datos: SolicitarSubidaImagenPlano, actor?: ActorMapa): Promise<SubidaImagenPlano> {
    const plano = await this.mapa.buscarPlano(planoId);
    if (!plano) throw new NotFoundException(`Plano ${planoId} no encontrado`);
    if (actor?.cargo === 'TECNICO_OPERADOR') {
      verificarPermisoDePlano(actor, await this.mapa.tieneVisitaActivaComoTitular(plano.proyectoId, actor.id));
    }
    const key = claveImagenPlano(planoId, datos.contentType, randomUUID());
    const uploadUrl = await this.almacen.urlDeSubida(key, datos.contentType);
    return { key, uploadUrl, expiresInSeconds: this.almacen.vigenciaSubidaSegundos };
  }
}
