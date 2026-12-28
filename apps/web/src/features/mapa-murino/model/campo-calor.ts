import { PALETA_CALOR, grillaDeCalor, radioDeCalor, rasterizarCalor, type FocoCalor, type PaletaCalor, type PuntoCalor, type Rgb } from '@gafer/contracts';

/**
 * Mapa de calor del aura en la web (spec §5.4): el campo de `@gafer/contracts` (el mismo de la app y del PDF) se
 * muestrea en una grilla chica y el navegador la estira con suavizado sobre el plano. Todo en píxeles del lienzo.
 */

/** Píxeles de pantalla por celda de la grilla: el campo es suave, así que más resolución no se nota. */
export const PIXELES_POR_CELDA = 4;
const MAXIMO_CELDAS = 240;

export interface RasterCalor {
  columnas: number;
  filas: number;
  pixeles: Uint8ClampedArray;
}

export interface EntradaCalor {
  /** Estaciones con su aura, en píxeles del área. */
  focos: readonly FocoCalor[];
  /** Todas las estaciones ubicadas (con o sin aura): su separación fija el radio de las manchas. */
  posiciones: readonly PuntoCalor[];
  ancho: number;
  alto: number;
  paleta?: PaletaCalor;
}

/** `null` si no hay nada que pintar: ninguna estación con aura o un área sin medir. */
export function rasterDeCalor({ focos, posiciones, ancho, alto, paleta = PALETA_CALOR }: EntradaCalor): RasterCalor | null {
  if (ancho <= 0 || alto <= 0 || !focos.some((f) => f.colorAura !== 'SIN_COLOR')) return null;
  const { columnas, filas } = grillaDeCalor(ancho, alto, PIXELES_POR_CELDA, MAXIMO_CELDAS);
  const radio = radioDeCalor(posiciones, Math.sqrt(ancho * alto));
  return { columnas, filas, pixeles: rasterizarCalor({ focos, radio, ancho, alto, columnas, filas, paleta }) };
}

/** Lleva la grilla a un <canvas> del tamaño de la grilla (quien lo muestra lo estira). `false` sin contexto 2D. */
export function volcarEnLienzo(lienzo: HTMLCanvasElement, raster: RasterCalor): boolean {
  lienzo.width = raster.columnas;
  lienzo.height = raster.filas;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return false;
  const imagen = ctx.createImageData(raster.columnas, raster.filas);
  imagen.data.set(raster.pixeles);
  ctx.putImageData(imagen, 0, 0);
  return true;
}

/** `#rgb`, `#rrggbb` o `rgb(r, g, b)` a componentes; `null` si no se reconoce. */
export function rgbDeCss(color: string): Rgb | null {
  const c = color.trim();
  const largo = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (largo) return [parseInt(largo[1], 16), parseInt(largo[2], 16), parseInt(largo[3], 16)];
  const corto = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(c);
  if (corto) return [parseInt(corto[1] + corto[1], 16), parseInt(corto[2] + corto[2], 16), parseInt(corto[3] + corto[3], 16)];
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

/** Paleta del calor con los colores del aura del tema vigente (`--gf-verde`, …); lo que no se lea queda como en el PDF. */
export function paletaCalorDelTema(leer: (token: string) => string): PaletaCalor {
  const color = (token: string, defecto: Rgb) => rgbDeCss(leer(token)) ?? defecto;
  return {
    VERDE: color('--gf-verde', PALETA_CALOR.VERDE),
    AMARILLO: color('--gf-amarillo', PALETA_CALOR.AMARILLO),
    NARANJA: color('--gf-naranja', PALETA_CALOR.NARANJA),
    ROJO: color('--gf-rojo', PALETA_CALOR.ROJO),
  };
}
