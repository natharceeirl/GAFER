import { describe, expect, it } from 'vitest';
import type { ColorAura } from '@gafer/contracts';
import { imagenDeCalor, PALETA_CALOR_APP, rasterDelPlano } from './mapa-calor';

const rect = { x: 10, y: 20, ancho: 300, alto: 150 };
const m = (x: number, y: number, colorAura: ColorAura) => ({ posicion: { x, y }, colorAura });
const alfa = (r: NonNullable<ReturnType<typeof rasterDelPlano>>, x: number, y: number) => {
  const col = Math.min(r.columnas - 1, Math.floor(x * r.columnas));
  const fila = Math.min(r.filas - 1, Math.floor(y * r.filas));
  return r.pixeles[(fila * r.columnas + col) * 4 + 3];
};

describe('mapa de calor del plano en la app', () => {
  it('sin estaciones con aura (o sin medir el plano) no hay capa', () => {
    expect(rasterDelPlano([m(0.5, 0.5, 'SIN_COLOR')], rect)).toBeNull();
    expect(rasterDelPlano([m(0.5, 0.5, 'ROJO')], { ...rect, ancho: 0 })).toBeNull();
    expect(imagenDeCalor(null)).toBeNull();
  });

  it('la grilla sigue la proporción del plano y tiñe con el rojo de la app sobre la estación roja', () => {
    const r = rasterDelPlano([m(0.3, 0.5, 'ROJO'), m(0.9, 0.9, 'SIN_COLOR')], rect)!;
    expect(r.columnas / r.filas).toBeCloseTo(2, 1);
    const col = Math.floor(0.3 * r.columnas);
    const fila = Math.floor(0.5 * r.filas);
    const o = (fila * r.columnas + col) * 4;
    expect(Array.from(r.pixeles.slice(o, o + 3))).toEqual([...PALETA_CALOR_APP.ROJO]);
    expect(r.pixeles[o + 3]).toBeGreaterThan(150);
    // Lejos de la estación roja (junto a la que no tiene aura) no hay color.
    expect(alfa(r, 0.95, 0.95)).toBe(0);
  });

  it('dos estaciones próximas con aura colorean el punto medio', () => {
    const r = rasterDelPlano([m(0.4, 0.5, 'NARANJA'), m(0.5, 0.5, 'NARANJA'), m(0.95, 0.1, 'SIN_COLOR')], rect)!;
    const sola = rasterDelPlano([m(0.4, 0.5, 'NARANJA'), m(0.5, 0.5, 'SIN_COLOR'), m(0.95, 0.1, 'SIN_COLOR')], rect)!;
    expect(alfa(r, 0.45, 0.5)).toBeGreaterThan(alfa(sola, 0.45, 0.5));
  });

  it('entrega la grilla a Skia como imagen RGBA sin premultiplicar', () => {
    const r = rasterDelPlano([m(0.5, 0.5, 'AMARILLO')], rect)!;
    const imagen = imagenDeCalor(r) as unknown as { info: { width: number; height: number; alphaType: number; colorType: number }; bytes: Uint8Array; filaBytes: number };
    expect(imagen.info).toMatchObject({ width: r.columnas, height: r.filas, alphaType: 3, colorType: 4 });
    expect(imagen.filaBytes).toBe(r.columnas * 4);
    expect(imagen.bytes).toHaveLength(r.pixeles.length);
  });

  it('100 estaciones (el máximo por plano) se calculan holgadas dentro de un cuadro', () => {
    const muchas = Array.from({ length: 100 }, (_, i) => m(0.05 + (i % 10) * 0.1, 0.05 + Math.floor(i / 10) * 0.1, (['VERDE', 'AMARILLO', 'NARANJA', 'ROJO', 'SIN_COLOR'] as const)[i % 5]));
    const grande = { x: 0, y: 0, ancho: 600, alto: 600 };
    rasterDelPlano(muchas, grande); // calentamiento del JIT
    const tiempos = Array.from({ length: 5 }, () => {
      const inicio = performance.now();
      rasterDelPlano(muchas, grande);
      return performance.now() - inicio;
    }).sort((a, b) => a - b);
    // Mediana: unos pocos ms en una máquina de desarrollo; el margen absorbe la carga de CI.
    expect(tiempos[2]).toBeLessThan(150);
  });
});
