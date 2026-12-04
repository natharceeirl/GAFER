import type { Punto } from './aura';

/**
 * Aviso que acompaña al mapa de un plano cuando le falta algo para leerse:
 * - `sin-estaciones`: todavía no hay estaciones (se crean con la primera visita registrada desde la app).
 * - `sin-ubicar`: el plano tiene imagen y estaciones, pero ninguna está ubicada sobre la imagen.
 */
export type AvisoPlano = 'sin-estaciones' | 'sin-ubicar' | null;

interface Entrada {
  estacionIds: string[];
  imagen: { ubicaciones: Record<string, Punto> } | null;
}

export function avisoDelPlano({ estacionIds, imagen }: Entrada): AvisoPlano {
  if (estacionIds.length === 0) return 'sin-estaciones';
  if (imagen && !estacionIds.some((id) => imagen.ubicaciones[id])) return 'sin-ubicar';
  return null;
}
