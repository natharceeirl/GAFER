import type { Punto } from './aura';

/**
 * Plano sin foto: el contorno y las estaciones se guardan en un espacio fijo de 0 a 1000 por eje, el mismo que usa la
 * app (posición sobre el plano 0..1 × 1000). Así lo trazado en la web se ve igual en cualquier pantalla y en el
 * teléfono, y lo que el técnico ubica en el teléfono cae en el mismo lugar en la web.
 */
export const ESCALA_PLANO = 1000;

/** Tamaño del lienzo en píxeles de pantalla. */
export interface TamanoLienzo {
  ancho: number;
  alto: number;
}

const limitar = (v: number) => Math.min(ESCALA_PLANO, Math.max(0, v));

/** Punto del lienzo (píxeles) al espacio guardado (0..1000, entero). */
export function aEspacioPlano(p: Punto, lienzo: TamanoLienzo): Punto {
  if (lienzo.ancho <= 0 || lienzo.alto <= 0) return { x: 0, y: 0 };
  return {
    x: limitar(Math.round((p.x / lienzo.ancho) * ESCALA_PLANO)),
    y: limitar(Math.round((p.y / lienzo.alto) * ESCALA_PLANO)),
  };
}

/** Punto guardado (0..1000) al lienzo (píxeles). */
export function aPixeles(p: Punto, lienzo: TamanoLienzo): Punto {
  return { x: (p.x * lienzo.ancho) / ESCALA_PLANO, y: (p.y * lienzo.alto) / ESCALA_PLANO };
}

/** Un radio expresado en el espacio guardado, en píxeles del lienzo (según su lado menor). */
export function radioEnPixeles(radio: number, lienzo: TamanoLienzo): number {
  return (radio * Math.min(lienzo.ancho, lienzo.alto)) / ESCALA_PLANO;
}
