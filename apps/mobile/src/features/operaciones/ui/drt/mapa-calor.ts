import { AlphaType, ColorType, Skia, type SkImage } from '@shopify/react-native-skia';
import { grillaDeCalor, radioDeCalor, rasterizarCalor, type PaletaCalor } from '@gafer/contracts';
import type { MarcadorMapa } from '../../model/mapa-estaciones';
import type { RectImagen } from '../../model/mapa-geometria';

/**
 * Mapa de calor del aura en el plano de la app (spec §5.4): el mismo campo que la web y el PDF (`@gafer/contracts`).
 * Se calcula en el espacio del contenido (la imagen ajustada al visor, antes del zoom), así escala con el plano como
 * la foto; los marcadores siguen encima a tamaño constante.
 */

/** Colores del aura de la app (los del halo de la leyenda, sin su transparencia): vivos, legibles al sol. */
export const PALETA_CALOR_APP: PaletaCalor = {
  VERDE: [34, 160, 90],
  AMARILLO: [240, 190, 20],
  NARANJA: [240, 120, 20],
  ROJO: [220, 40, 30],
};

/** dp del contenido por celda: el campo es suave y Skia lo estira con filtrado lineal. */
const DP_POR_CELDA = 3;
const MAXIMO_CELDAS = 200;

export interface RasterCalorApp {
  columnas: number;
  filas: number;
  pixeles: Uint8ClampedArray;
}

/** Campo de las estaciones ubicadas sobre `rect`; `null` si ninguna tiene aura o el plano aún no se midió. */
export function rasterDelPlano(marcadores: readonly Pick<MarcadorMapa, 'posicion' | 'colorAura'>[], rect: RectImagen): RasterCalorApp | null {
  if (rect.ancho <= 0 || rect.alto <= 0 || !marcadores.some((m) => m.colorAura !== 'SIN_COLOR')) return null;
  const focos = marcadores.map((m) => ({ x: m.posicion.x * rect.ancho, y: m.posicion.y * rect.alto, colorAura: m.colorAura }));
  const { columnas, filas } = grillaDeCalor(rect.ancho, rect.alto, DP_POR_CELDA, MAXIMO_CELDAS);
  const radio = radioDeCalor(focos, Math.sqrt(rect.ancho * rect.alto));
  return { columnas, filas, pixeles: rasterizarCalor({ focos, radio, ancho: rect.ancho, alto: rect.alto, columnas, filas, paleta: PALETA_CALOR_APP }) };
}

/** La grilla como imagen de Skia (RGBA sin premultiplicar), para dibujarla estirada sobre el plano. */
export function imagenDeCalor(raster: RasterCalorApp | null): SkImage | null {
  if (!raster) return null;
  const datos = Skia.Data.fromBytes(new Uint8Array(raster.pixeles.buffer, raster.pixeles.byteOffset, raster.pixeles.byteLength));
  return Skia.Image.MakeImage(
    { width: raster.columnas, height: raster.filas, alphaType: AlphaType.Unpremul, colorType: ColorType.RGBA_8888 },
    datos,
    raster.columnas * 4,
  );
}
