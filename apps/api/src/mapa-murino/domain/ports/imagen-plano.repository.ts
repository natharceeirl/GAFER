import type { PosicionEnImagen, TipoImagenPlano, UbicacionEnImagen } from '@gafer/contracts';

/** Una versión de la imagen de fondo de un plano (GAF-101). Una versión guardada no cambia. */
export interface VersionImagenPlano {
  planoId: string;
  version: number;
  storageKey: string;
  contentType: TipoImagenPlano;
  tamanoBytes: number;
  /** AAAA-MM-DD: día (Lima) en que se subió; desde ese día las visitas se ven sobre ella. */
  vigenteDesde: string;
}

export interface NuevaImagenPlano {
  storageKey: string;
  contentType: TipoImagenPlano;
  tamanoBytes: number;
  vigenteDesde: string;
  /** Personal que la subió. */
  subidaPor: string;
}

export interface ImagenPlanoRepository {
  /** Versiones del plano, de la primera a la vigente (la de número mayor). */
  versiones(planoId: string): Promise<VersionImagenPlano[]>;
  /** Agrega la versión siguiente y la deja vigente. Falla con `ConflictoMapaError` si la clave ya se usó. */
  agregarVersion(planoId: string, nueva: NuevaImagenPlano): Promise<VersionImagenPlano>;
  ubicaciones(planoId: string, version: number): Promise<UbicacionEnImagen[]>;
  /**
   * Ubica (o mueve) la estación sobre la versión vigente y devuelve esa versión. Es atómico respecto de un reemplazo
   * de la imagen: nunca escribe sobre una versión anterior. Falla con `ConflictoMapaError` si el plano no tiene imagen.
   */
  ubicarEnVigente(planoId: string, estacionId: string, posicion: PosicionEnImagen): Promise<number>;
  /** La estación pertenece al plano (alguna vez se registró en él). */
  estacionDelPlano(planoId: string, estacionId: string): Promise<boolean>;
}

export const IMAGEN_PLANO_REPOSITORY = Symbol('IMAGEN_PLANO_REPOSITORY');
