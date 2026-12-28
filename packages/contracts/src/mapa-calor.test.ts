import { describe, expect, it } from 'vitest';
import {
  FACTOR_RADIO_CALOR,
  PALETA_CALOR,
  RADIO_CALOR_MAX,
  RADIO_CALOR_MIN,
  RADIO_CALOR_POR_DEFECTO,
  calorEnPunto,
  colorDelCalor,
  grillaDeCalor,
  radioDeCalor,
  rasterizarCalor,
  type FocoCalor,
} from './mapa-calor';

const alfaEn = (focos: FocoCalor[], radio: number, x: number, y: number) => colorDelCalor(calorEnPunto(focos, radio, { x, y }))[3];

describe('radioDeCalor', () => {
  it('sigue la separación típica entre estaciones (mediana del vecino más cercano)', () => {
    const juntas = [0, 150, 300, 450].map((x) => ({ x: 200 + x, y: 500 }));
    const separadas = [0, 220, 440, 660].map((x) => ({ x: 100 + x, y: 500 }));
    expect(radioDeCalor(juntas, 1000)).toBeCloseTo(FACTOR_RADIO_CALOR * 150);
    expect(radioDeCalor(separadas, 1000)).toBeCloseTo(FACTOR_RADIO_CALOR * 220);
    expect(radioDeCalor(separadas, 1000)).toBeGreaterThan(radioDeCalor(juntas, 1000));
  });

  it('se acota a la escala del plano', () => {
    const pegadas = [{ x: 500, y: 500 }, { x: 501, y: 500 }];
    const lejanas = [{ x: 0, y: 0 }, { x: 1000, y: 1000 }];
    expect(radioDeCalor(pegadas, 1000)).toBeCloseTo(RADIO_CALOR_MIN * 1000);
    expect(radioDeCalor(lejanas, 1000)).toBeCloseTo(RADIO_CALOR_MAX * 1000);
  });

  it('con menos de dos estaciones (o todas en el mismo lugar) usa el radio por defecto', () => {
    expect(radioDeCalor([], 1000)).toBeCloseTo(RADIO_CALOR_POR_DEFECTO * 1000);
    expect(radioDeCalor([{ x: 1, y: 1 }], 1000)).toBeCloseTo(RADIO_CALOR_POR_DEFECTO * 1000);
    expect(radioDeCalor([{ x: 1, y: 1 }, { x: 1, y: 1 }], 1000)).toBeCloseTo(RADIO_CALOR_POR_DEFECTO * 1000);
  });

  it('no depende de las unidades: escalar posiciones y escala escala el radio', () => {
    const plano = [{ x: 70, y: 70 }, { x: 330, y: 70 }, { x: 400, y: 215 }, { x: 730, y: 70 }];
    const enPuntos = plano.map((p) => ({ x: p.x * 0.5, y: p.y * 0.5 }));
    expect(radioDeCalor(enPuntos, 500)).toBeCloseTo(radioDeCalor(plano, 1000) * 0.5);
  });
});

describe('calorEnPunto y colorDelCalor', () => {
  const radio = 60;

  it('una estación sola: máximo en su centro y se desvanece con la distancia', () => {
    const focos: FocoCalor[] = [{ x: 0, y: 0, colorAura: 'ROJO' }];
    const centro = alfaEn(focos, radio, 0, 0);
    const cerca = alfaEn(focos, radio, 1.5 * radio, 0);
    const lejos = alfaEn(focos, radio, 2 * radio, 0);
    // Una ROJA sola ya llega al tope en su centro: la zona se ve de un vistazo.
    expect(centro).toBeCloseTo(0.8);
    expect(alfaEn(focos, radio, 0.8 * radio, 0)).toBeCloseTo(centro);
    expect(cerca).toBeLessThan(centro);
    expect(lejos).toBeLessThan(cerca);
    expect(alfaEn(focos, radio, 5 * radio, 0)).toBe(0);
  });

  it('dos estaciones próximas con aura activa colorean el punto medio más que cada una sola', () => {
    const d = radio / FACTOR_RADIO_CALOR;
    const a: FocoCalor = { x: 0, y: 0, colorAura: 'NARANJA' };
    const b: FocoCalor = { x: d, y: 0, colorAura: 'NARANJA' };
    const medioJuntas = alfaEn([a, b], radio, d / 2, 0);
    const medioSola = alfaEn([a], radio, d / 2, 0);
    expect(medioJuntas).toBeGreaterThan(medioSola);
    // A la separación típica, el área entre las dos conserva más de la mitad del color de cada estación.
    expect(medioJuntas).toBeGreaterThan(0.5 * alfaEn([a, b], radio, 0, 0));
  });

  it('una estación sin aura no aporta nada', () => {
    const conAura: FocoCalor = { x: 0, y: 0, colorAura: 'AMARILLO' };
    const sinAura: FocoCalor = { x: 10, y: 0, colorAura: 'SIN_COLOR' };
    expect(calorEnPunto([sinAura], radio, { x: 10, y: 0 }).densidad).toBe(0);
    expect(colorDelCalor(calorEnPunto([sinAura], radio, { x: 10, y: 0 }))).toEqual([0, 0, 0, 0]);
    expect(calorEnPunto([conAura, sinAura], radio, { x: 5, y: 0 })).toEqual(calorEnPunto([conAura], radio, { x: 5, y: 0 }));
  });

  it('a mayor nivel, más intensidad: ROJO > NARANJA > AMARILLO > VERDE', () => {
    const alfa = (colorAura: FocoCalor['colorAura']) => alfaEn([{ x: 0, y: 0, colorAura }], radio, 0, 0);
    expect(alfa('ROJO')).toBeGreaterThan(alfa('NARANJA'));
    expect(alfa('NARANJA')).toBeGreaterThan(alfa('AMARILLO'));
    expect(alfa('AMARILLO')).toBeGreaterThan(alfa('VERDE'));
    expect(alfa('VERDE')).toBeGreaterThan(0.2);
  });

  it('el tono sigue el nivel: una estación roja sola se pinta con el rojo de la paleta', () => {
    const [r, g, b] = colorDelCalor(calorEnPunto([{ x: 0, y: 0, colorAura: 'ROJO' }], radio, { x: 0, y: 0 }));
    expect([r, g, b]).toEqual([...PALETA_CALOR.ROJO]);
  });

  it('entre una roja y una verde el tono queda entre ambos niveles', () => {
    const focos: FocoCalor[] = [{ x: 0, y: 0, colorAura: 'ROJO' }, { x: 100, y: 0, colorAura: 'VERDE' }];
    const { nivel } = calorEnPunto(focos, radio, { x: 50, y: 0 });
    expect(nivel).toBeGreaterThan(1);
    expect(nivel).toBeLessThan(4);
  });
});

describe('rasterizarCalor', () => {
  it('coincide con calorEnPunto en el centro de cada celda', () => {
    const focos: FocoCalor[] = [{ x: 30, y: 40, colorAura: 'ROJO' }, { x: 70, y: 40, colorAura: 'AMARILLO' }];
    const pixeles = rasterizarCalor({ focos, radio: 15, ancho: 100, alto: 80, columnas: 10, filas: 8 });
    expect(pixeles).toHaveLength(10 * 8 * 4);
    for (const [col, fila] of [[3, 4], [5, 4], [7, 3], [0, 0]]) {
      const esperado = colorDelCalor(calorEnPunto(focos, 15, { x: col * 10 + 5, y: fila * 10 + 5 }));
      const o = (fila * 10 + col) * 4;
      expect(pixeles[o + 3]).toBe(Math.round(esperado[3] * 255));
      if (esperado[3] > 0) expect(pixeles[o]).toBe(Math.round(esperado[0]));
    }
  });

  it('sin focos con aura deja la grilla transparente', () => {
    const pixeles = rasterizarCalor({ focos: [{ x: 5, y: 5, colorAura: 'SIN_COLOR' }], radio: 5, ancho: 10, alto: 10, columnas: 4, filas: 4 });
    expect(pixeles.every((v) => v === 0)).toBe(true);
  });

  it('100 estaciones en una grilla de 256 × 256 caben en el presupuesto de un cuadro', () => {
    const focos: FocoCalor[] = Array.from({ length: 100 }, (_, i) => ({
      x: 50 + (i % 10) * 100,
      y: 50 + Math.floor(i / 10) * 100,
      colorAura: (['VERDE', 'AMARILLO', 'NARANJA', 'ROJO', 'SIN_COLOR'] as const)[i % 5],
    }));
    const radio = radioDeCalor(focos, 1000);
    const opciones = { focos, radio, ancho: 1000, alto: 1000, columnas: 256, filas: 256 };
    rasterizarCalor(opciones); // calentamiento del JIT
    const tiempos = Array.from({ length: 5 }, () => {
      const inicio = performance.now();
      rasterizarCalor(opciones);
      return performance.now() - inicio;
    }).sort((a, b) => a - b);
    expect(rasterizarCalor(opciones).some((v) => v > 0)).toBe(true);
    // Mediana: en una máquina de desarrollo ronda los 13 ms; el margen absorbe la carga de CI.
    expect(tiempos[2]).toBeLessThan(50);
  });
});

describe('grillaDeCalor', () => {
  it('respeta la proporción y el máximo por lado', () => {
    expect(grillaDeCalor(800, 400, 4)).toEqual({ columnas: 200, filas: 100 });
    expect(grillaDeCalor(4000, 1000, 4, 256)).toEqual({ columnas: 256, filas: 64 });
    expect(grillaDeCalor(0, 100, 4)).toEqual({ columnas: 0, filas: 0 });
  });
});
