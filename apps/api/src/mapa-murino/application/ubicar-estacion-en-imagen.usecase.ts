import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ImagenDelPlano, PosicionEnImagen } from '@gafer/contracts';
import { IMAGEN_PLANO_REPOSITORY, ImagenPlanoRepository } from '../domain/ports/imagen-plano.repository';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';
import { LeerImagenPlanoUseCase } from './leer-imagen-plano.usecase';

/**
 * Ubica o mueve una estación sobre la imagen vigente del plano, con posición relativa a la imagen (0 a 1), así que
 * se ve igual con cualquier tamaño de pantalla. No toca lo registrado en las visitas ni la posición que envía la app.
 */
@Injectable()
export class UbicarEstacionEnImagenUseCase {
  constructor(
    @Inject(MAPA_REPOSITORY) private readonly mapa: MapaRepository,
    @Inject(IMAGEN_PLANO_REPOSITORY) private readonly repo: ImagenPlanoRepository,
    private readonly leer: LeerImagenPlanoUseCase,
  ) {}

  async ejecutar(planoId: string, estacionId: string, posicion: PosicionEnImagen): Promise<ImagenDelPlano> {
    if (!(await this.mapa.buscarPlano(planoId))) throw new NotFoundException(`Plano ${planoId} no encontrado`);
    if (!(await this.repo.estacionDelPlano(planoId, estacionId))) {
      throw new NotFoundException(`La estación ${estacionId} no está registrada en el plano ${planoId}`);
    }
    const version = await this.repo.ubicarEnVigente(planoId, estacionId, posicion);
    const elegida = (await this.repo.versiones(planoId)).find((v) => v.version === version)!;
    return this.leer.describir(elegida);
  }
}
