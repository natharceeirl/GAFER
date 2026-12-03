import { LIMITES_IMAGEN_PLANO, TipoImagenPlanoSchema, type TipoImagenPlano } from '@gafer/contracts';
import type { Punto } from './aura';

/**
 * Imagen de fondo del plano (GAF-101): un plano dibujado en Office (PNG o JPEG) o una captura satelital.
 * Las estaciones se guardan con posición relativa a la imagen (0 a 1), así se ven igual en cualquier tamaño.
 */

/** Motivo por el que el archivo no sirve como imagen del plano, o `null` si sirve. El servidor lo vuelve a validar. */
export function errorDeImagenPlano(archivo: File): string | null {
  if (!TipoImagenPlanoSchema.safeParse(archivo.type).success) return 'La imagen del plano debe ser PNG o JPEG.';
  if (archivo.size === 0) return 'El archivo está vacío.';
  if (archivo.size > LIMITES_IMAGEN_PLANO.maxBytes) return 'La imagen del plano no puede superar 10 MB.';
  return null;
}

export const tipoDeImagen = (archivo: File) => archivo.type as TipoImagenPlano;

interface Medida {
  left: number;
  top: number;
  width: number;
  height: number;
}

const redondear = (n: number) => Math.round(n * 10000) / 10000;
const acotar = (n: number) => Math.min(1, Math.max(0, n));

/** Posición relativa a la imagen de un punto de la pantalla; fuera de la imagen queda en el borde. */
export function posicionRelativa(clientX: number, clientY: number, medida: Medida): Punto | null {
  if (medida.width <= 0 || medida.height <= 0) return null;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  return {
    x: redondear(acotar((clientX - medida.left) / medida.width)),
    y: redondear(acotar((clientY - medida.top) / medida.height)),
  };
}
