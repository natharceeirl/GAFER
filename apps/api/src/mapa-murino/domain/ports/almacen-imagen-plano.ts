import type { TipoImagenPlano } from '@gafer/contracts';

/** Lo que el servidor lee de una imagen subida para validarla: su tamaño real y sus primeros bytes. */
export interface ArchivoImagenPlano {
  tamanoBytes: number;
  inicio: Uint8Array;
}

/** Almacenamiento de las imágenes de los planos (MinIO S3 en producción). */
export interface AlmacenImagenPlano {
  /** Segundos que vale la URL de subida. */
  readonly vigenciaSubidaSegundos: number;
  /** URL prefirmada para que el navegador suba el archivo con un PUT directo, con ese tipo de contenido. */
  urlDeSubida(clave: string, tipo: TipoImagenPlano): Promise<string>;
  /** URL prefirmada y de vida corta para ver la imagen. */
  urlDeDescarga(clave: string): Promise<string>;
  /** Tamaño y primeros `bytes` del archivo; `null` si no existe. */
  leerInicio(clave: string, bytes: number): Promise<ArchivoImagenPlano | null>;
}

export const ALMACEN_IMAGEN_PLANO = Symbol('ALMACEN_IMAGEN_PLANO');
