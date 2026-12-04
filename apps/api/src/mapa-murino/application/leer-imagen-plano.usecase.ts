import { Inject, Injectable } from '@nestjs/common';
import type { ImagenDelPlano } from '@gafer/contracts';
import { UbicacionResuelta, ubicacionesParaVersion, versionParaFecha } from '../domain/imagen-plano';
import { ALMACEN_IMAGEN_PLANO, AlmacenImagenPlano } from '../domain/ports/almacen-imagen-plano';
import { IMAGEN_PLANO_REPOSITORY, ImagenPlanoRepository, VersionImagenPlano } from '../domain/ports/imagen-plano.repository';

/**
 * Ubicaciones con que se dibuja una visita sobre la versión `version`: las suyas y, para las estaciones que no se
 * ubicaron en ella, las de otra versión (`ubicacionesParaVersion`). Lee todas las versiones del plano; no escribe.
 */
export async function ubicacionesResueltas(
  repo: ImagenPlanoRepository,
  planoId: string,
  versiones: readonly VersionImagenPlano[],
  version: number,
): Promise<UbicacionResuelta[]> {
  const porVersion = await Promise.all(versiones.map(async (v) => ({ version: v.version, ubicaciones: await repo.ubicaciones(planoId, v.version) })));
  return ubicacionesParaVersion(version, porVersion);
}

/** Imagen de fondo de un plano con sus estaciones ubicadas, lista para mostrar (URL prefirmada de vida corta). */
@Injectable()
export class LeerImagenPlanoUseCase {
  constructor(
    @Inject(IMAGEN_PLANO_REPOSITORY) private readonly repo: ImagenPlanoRepository,
    @Inject(ALMACEN_IMAGEN_PLANO) private readonly almacen: AlmacenImagenPlano,
  ) {}

  /**
   * La imagen vigente (la última subida) con las ubicaciones guardadas en ella, que son las que se editan; `null` si
   * el plano no tiene imagen y se dibuja sobre la cuadrícula.
   */
  async vigente(planoId: string): Promise<ImagenDelPlano | null> {
    const versiones = await this.repo.versiones(planoId);
    const ultima = versiones[versiones.length - 1];
    return ultima ? this.describir(ultima) : null;
  }

  /**
   * La imagen con que se ve una visita de ese día (ver la decisión de historial en `domain/imagen-plano.ts`). Si el
   * plano tiene imagen, toda visita se ve sobre una: también las anteriores a la primera subida. Las estaciones que no
   * se ubicaron en esa versión toman su lugar en otra y llegan con `posicionHeredada: true`.
   */
  async paraFecha(planoId: string, fecha: string): Promise<ImagenDelPlano | null> {
    const versiones = await this.repo.versiones(planoId);
    const version = versionParaFecha(versiones, fecha);
    const elegida = versiones.find((v) => v.version === version);
    if (!elegida) return null;
    const [url, ubicaciones] = await Promise.all([
      this.almacen.urlDeDescarga(elegida.storageKey),
      ubicacionesResueltas(this.repo, planoId, versiones, elegida.version),
    ]);
    return { version: elegida.version, url, contentType: elegida.contentType, vigenteDesde: elegida.vigenteDesde, ubicaciones };
  }

  async describir(v: VersionImagenPlano): Promise<ImagenDelPlano> {
    const [url, ubicaciones] = await Promise.all([this.almacen.urlDeDescarga(v.storageKey), this.repo.ubicaciones(v.planoId, v.version)]);
    return { version: v.version, url, contentType: v.contentType, vigenteDesde: v.vigenteDesde, ubicaciones };
  }
}
