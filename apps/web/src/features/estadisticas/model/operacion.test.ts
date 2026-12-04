import { describe, expect, it } from 'vitest';
import type { ConsumoMensualInsumo, ServiciosPorTipoResponse } from '@gafer/contracts';
import { consumoDelInsumo, insumosMasUsados, nombreUnidad, serviciosPorTipoPorMes } from './operacion';

const CEROS = { DSF: 0, DSS: 0, DRT: 0, LRA: 0, LTG: 0, LTS: 0, LAM: 0 };

describe('serviciosPorTipoPorMes: barras apiladas por mes', () => {
  const respuesta: ServiciosPorTipoResponse = {
    desde: '2026-10-01',
    hasta: '2026-11-30',
    total: 6,
    totales: { ...CEROS, DRT: 3, DSF: 1, LAM: 2 },
    porMes: [
      { mes: '2026-10', total: 2, porTipo: { ...CEROS, DRT: 1, LAM: 1 } },
      { mes: '2026-11', total: 4, porTipo: { ...CEROS, DRT: 2, DSF: 1, LAM: 1 } },
    ],
  };

  it('usa como series solo los tipos con servicios, del más frecuente al menos, con su nombre y total', () => {
    const { series } = serviciosPorTipoPorMes(respuesta);
    expect(series.map((s) => [s.tipo, s.nombre, s.total])).toEqual([
      ['DRT', 'Desratización', 3],
      ['LAM', 'Limpieza de ambientes', 2],
      ['DSF', 'Desinfección', 1],
    ]);
    // Cada tipo conserva su color aunque cambie el orden.
    expect(new Set(series.map((s) => s.tono)).size).toBe(3);
  });

  it('cada mes trae los valores en el orden de las series', () => {
    const { grupos } = serviciosPorTipoPorMes(respuesta);
    expect(grupos).toEqual([
      { clave: '2026-10', etiqueta: 'oct', valores: [1, 1, 0] },
      { clave: '2026-11', etiqueta: 'nov', valores: [2, 1, 1] },
    ]);
  });
});

function insumo(nombre: string, inspecciones: number, cambios: Partial<ConsumoMensualInsumo> = {}): ConsumoMensualInsumo {
  return { insumoId: `id-${nombre}`, nombre, unidad: 'L', inspecciones, total: 1, porMes: [], ...cambios };
}

describe('insumosMasUsados', () => {
  it('conserva el orden del API (más usados primero) y corta en N', () => {
    const lista = [insumo('A', 5), insumo('B', 3), insumo('C', 1)];
    expect(insumosMasUsados(lista, 2).map((i) => i.nombre)).toEqual(['A', 'B']);
  });
});

describe('consumoDelInsumo', () => {
  const lista = [
    insumo('Ciper', 4, { porMes: [{ mes: '2026-11', cantidad: 1.5 }] }),
    insumo('Gel', 2, { unidad: 'G' }),
  ];

  it('elige el insumo pedido; si ya no está en la lista, el más usado', () => {
    expect(consumoDelInsumo(lista, 'id-Gel')?.nombre).toBe('Gel');
    expect(consumoDelInsumo(lista, 'otro')?.nombre).toBe('Ciper');
    expect(consumoDelInsumo([], 'otro')).toBeUndefined();
  });
});

describe('nombreUnidad', () => {
  it('muestra la unidad del catálogo como se lee', () => {
    expect(nombreUnidad('L')).toBe('L');
    expect(nombreUnidad('ML')).toBe('ml');
    expect(nombreUnidad('KG')).toBe('kg');
    expect(nombreUnidad('G')).toBe('g');
    expect(nombreUnidad('BLOQUE')).toBe('bloques');
    expect(nombreUnidad('SOBRE')).toBe('sobres');
    expect(nombreUnidad('UNIDAD')).toBe('unidades');
  });
});
