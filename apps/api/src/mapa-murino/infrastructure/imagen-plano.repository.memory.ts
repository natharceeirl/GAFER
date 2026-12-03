import type { PosicionEnImagen, UbicacionEnImagen } from '@gafer/contracts';
import { ConflictoMapaError } from '../domain/registro-visita';
import { ImagenPlanoRepository, NuevaImagenPlano, VersionImagenPlano } from '../domain/ports/imagen-plano.repository';

/** Repositorio en memoria para pruebas: mismas garantías que la migración 015 (claves únicas, versiones anteriores congeladas). */
export class ImagenPlanoRepositoryMemory implements ImagenPlanoRepository {
  private readonly lista: VersionImagenPlano[] = [];
  /** `${planoId}:${version}` -> estacionId -> posición */
  private readonly ubicadas = new Map<string, Map<string, PosicionEnImagen>>();
  private readonly estaciones = new Set<string>();

  sembrarEstacion(planoId: string, estacionId: string): void {
    this.estaciones.add(`${planoId}:${estacionId}`);
  }

  async versiones(planoId: string): Promise<VersionImagenPlano[]> {
    return this.lista.filter((v) => v.planoId === planoId).map((v) => ({ ...v }));
  }

  async agregarVersion(planoId: string, nueva: NuevaImagenPlano): Promise<VersionImagenPlano> {
    if (this.lista.some((v) => v.storageKey === nueva.storageKey)) {
      throw new ConflictoMapaError('Esa imagen ya se registró en el plano: suba el archivo otra vez');
    }
    const version = (await this.versiones(planoId)).length + 1;
    const guardada: VersionImagenPlano = {
      planoId,
      version,
      storageKey: nueva.storageKey,
      contentType: nueva.contentType,
      tamanoBytes: nueva.tamanoBytes,
      vigenteDesde: nueva.vigenteDesde,
    };
    this.lista.push(guardada);
    return { ...guardada };
  }

  async ubicaciones(planoId: string, version: number): Promise<UbicacionEnImagen[]> {
    return [...(this.ubicadas.get(`${planoId}:${version}`) ?? new Map<string, PosicionEnImagen>()).entries()].map(([estacionId, posicion]) => ({
      estacionId,
      posicion: { ...posicion },
    }));
  }

  async ubicarEnVigente(planoId: string, estacionId: string, posicion: PosicionEnImagen): Promise<number> {
    const version = (await this.versiones(planoId)).length;
    if (version === 0) throw new ConflictoMapaError('El plano no tiene imagen: súbala antes de ubicar estaciones');
    const clave = `${planoId}:${version}`;
    const mapa = this.ubicadas.get(clave) ?? new Map<string, PosicionEnImagen>();
    mapa.set(estacionId, { ...posicion });
    this.ubicadas.set(clave, mapa);
    return version;
  }

  async estacionDelPlano(planoId: string, estacionId: string): Promise<boolean> {
    return this.estaciones.has(`${planoId}:${estacionId}`);
  }
}
