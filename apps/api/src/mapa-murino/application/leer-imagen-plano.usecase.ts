import { Inject, Injectable } from '@nestjs/common';
import type { ImagenDelPlano } from '@gafer/contracts';
import { versionParaFecha } from '../domain/imagen-plano';
import { ALMACEN_IMAGEN_PLANO, AlmacenImagenPlano } from '../domain/ports/almacen-imagen-plano';
import { IMAGEN_PLANO_REPOSITORY, ImagenPlanoRepository, VersionImagenPlano } from '../domain/ports/imagen-plano.repository';

/** Imagen de fondo de un plano con sus estaciones ubicadas, lista para mostrar (URL prefirmada de vida corta). */
@Injectable()
export class LeerImagenPlanoUseCase {
  constructor(
    @Inject(IMAGEN_PLANO_REPOSITORY) private readonly repo: ImagenPlanoRepository,
    @Inject(ALMACEN_IMAGEN_PLANO) private readonly almacen: AlmacenImagenPlano,
  ) {}

  /** La imagen vigente (la última subida); `null` si el plano no tiene imagen y se dibuja sobre la cuadrícula. */
  async vigente(planoId: string): Promise<ImagenDelPlano | null> {
    const versiones = await this.repo.versiones(planoId);
    const ultima = versiones[versiones.length - 1];
    return ultima ? this.describir(ultima) : null;
  }

  /** La imagen con que se ve una visita de ese día (ver la decisión de historial en `domain/imagen-plano.ts`). */
  async paraFecha(planoId: string, fecha: string): Promise<ImagenDelPlano | null> {
    const versiones = await this.repo.versiones(planoId);
    const version = versionParaFecha(versiones, fecha);
    const elegida = versiones.find((v) => v.version === version);
    return elegida ? this.describir(elegida) : null;
  }

  async describir(v: VersionImagenPlano): Promise<ImagenDelPlano> {
    const [url, ubicaciones] = await Promise.all([this.almacen.urlDeDescarga(v.storageKey), this.repo.ubicaciones(v.planoId, v.version)]);
    return { version: v.version, url, contentType: v.contentType, vigenteDesde: v.vigenteDesde, ubicaciones };
  }
}
