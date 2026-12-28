import { describe, expect, it } from 'vitest';
import { PALETA_CALOR } from '@gafer/contracts';
import { paletaCalorDelTema, rasterDeCalor, rgbDeCss } from './campo-calor';

describe('campo de calor en la web', () => {
  it('lee colores CSS en hex largo, corto y rgb()', () => {
    expect(rgbDeCss(' #9c2c21 ')).toEqual([0x9c, 0x2c, 0x21]);
    expect(rgbDeCss('#fa0')).toEqual([255, 170, 0]);
    expect(rgbDeCss('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(rgbDeCss('var(--x)')).toBeNull();
  });

  it('toma la paleta del tema y completa con la del PDF lo que no puede leer', () => {
    const tema: Record<string, string> = { '--gf-rojo': '#dd6a58', '--gf-verde': '' };
    const paleta = paletaCalorDelTema((t) => tema[t] ?? '');
    expect(paleta.ROJO).toEqual([0xdd, 0x6a, 0x58]);
    expect(paleta.VERDE).toEqual(PALETA_CALOR.VERDE);
  });

  it('sin estaciones con aura o con un área sin medir no hay nada que pintar', () => {
    expect(rasterDeCalor({ focos: [{ x: 1, y: 1, colorAura: 'SIN_COLOR' }], posiciones: [], ancho: 100, alto: 100 })).toBeNull();
    expect(rasterDeCalor({ focos: [{ x: 1, y: 1, colorAura: 'ROJO' }], posiciones: [], ancho: 0, alto: 100 })).toBeNull();
  });

  it('una grilla de unas 4 px por celda, con el tope de celdas por lado', () => {
    const r = rasterDeCalor({ focos: [{ x: 50, y: 50, colorAura: 'ROJO' }], posiciones: [{ x: 50, y: 50 }], ancho: 400, alto: 200 })!;
    expect([r.columnas, r.filas]).toEqual([100, 50]);
    const grande = rasterDeCalor({ focos: [{ x: 50, y: 50, colorAura: 'ROJO' }], posiciones: [{ x: 50, y: 50 }], ancho: 2400, alto: 1200 })!;
    expect(grande.columnas).toBe(240);
    expect(grande.pixeles).toHaveLength(grande.columnas * grande.filas * 4);
  });
});
