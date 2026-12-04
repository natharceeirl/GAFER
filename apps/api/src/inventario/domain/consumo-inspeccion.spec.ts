import { claveConsumo, planificarDescuento } from './consumo-inspeccion';

const A = 'insumo-a';
const B = 'insumo-b';
const unidades = new Map([
  [A, 'L' as const],
  [B, 'KG' as const],
]);

describe('planificarDescuento (GAF-78)', () => {
  it('primer cierre: un CONSUMO negativo por insumo y lote, convertido a la unidad del insumo', () => {
    const plan = planificarDescuento(
      [
        { insumoId: A, lote: 'l-1', cantidad: 500, unidad: 'ml' },
        { insumoId: B, lote: 'L-9', cantidad: 2, unidad: 'kg' },
      ],
      unidades,
      new Map(),
    );

    expect(plan.movimientos).toEqual([
      { tipo: 'CONSUMO', insumoId: A, lote: 'L-1', cantidad: -0.5, unidad: 'L', cantidadRegistrada: 500, unidadRegistrada: 'ml' },
      { tipo: 'CONSUMO', insumoId: B, lote: 'L-9', cantidad: -2, unidad: 'KG', cantidadRegistrada: 2, unidadRegistrada: 'kg' },
    ]);
    expect(plan.pendientes).toEqual([]);
  });

  it('suma las líneas del mismo insumo y lote', () => {
    const plan = planificarDescuento(
      [
        { insumoId: A, lote: 'L-1', cantidad: 1, unidad: 'L' },
        { insumoId: A, lote: 'L-1', cantidad: 250, unidad: 'ml' },
      ],
      unidades,
      new Map(),
    );
    expect(plan.movimientos).toEqual([
      { tipo: 'CONSUMO', insumoId: A, lote: 'L-1', cantidad: -1.25, unidad: 'L', cantidadRegistrada: null, unidadRegistrada: null },
    ]);
  });

  it('volver a cerrar con lo mismo no genera movimientos (nunca descuenta dos veces)', () => {
    const ya = new Map([[claveConsumo(A, 'L-1'), -0.5]]);
    const plan = planificarDescuento([{ insumoId: A, lote: 'L-1', cantidad: 500, unidad: 'ml' }], unidades, ya);
    expect(plan.movimientos).toEqual([]);
  });

  it('volver a cerrar con otra cantidad descuenta o devuelve solo la diferencia', () => {
    const ya = new Map([[claveConsumo(A, 'L-1'), -0.5]]);
    const mas = planificarDescuento([{ insumoId: A, lote: 'L-1', cantidad: 0.8, unidad: 'L' }], unidades, ya);
    expect(mas.movimientos).toEqual([
      { tipo: 'AJUSTE_CONSUMO', insumoId: A, lote: 'L-1', cantidad: -0.3, unidad: 'L', cantidadRegistrada: null, unidadRegistrada: null },
    ]);
    const menos = planificarDescuento([{ insumoId: A, lote: 'L-1', cantidad: 0.2, unidad: 'L' }], unidades, ya);
    expect(menos.movimientos).toEqual([
      { tipo: 'AJUSTE_CONSUMO', insumoId: A, lote: 'L-1', cantidad: 0.3, unidad: 'L', cantidadRegistrada: null, unidadRegistrada: null },
    ]);
  });

  it('un consumo que ya no figura en el nuevo cierre se devuelve completo', () => {
    const ya = new Map([[claveConsumo(B, 'L-9'), -2]]);
    const plan = planificarDescuento([], unidades, ya);
    expect(plan.movimientos).toEqual([
      { tipo: 'AJUSTE_CONSUMO', insumoId: B, lote: 'L-9', cantidad: 2, unidad: 'KG', cantidadRegistrada: null, unidadRegistrada: null },
    ]);
  });

  it('una unidad incompatible no descuenta: queda como pendiente con el motivo', () => {
    const plan = planificarDescuento([{ insumoId: B, lote: 'L-9', cantidad: 30, unidad: 'ml' }], unidades, new Map());
    expect(plan.movimientos).toEqual([]);
    expect(plan.pendientes).toEqual([
      { insumoId: B, lote: 'L-9', cantidadRegistrada: 30, unidadRegistrada: 'ml', motivo: 'La unidad ml no se puede convertir a KG' },
    ]);
  });

  it('un insumo que ya no existe en el catálogo queda pendiente', () => {
    const plan = planificarDescuento([{ insumoId: 'borrado', lote: 'X', cantidad: 1, unidad: 'L' }], unidades, new Map());
    expect(plan.movimientos).toEqual([]);
    expect(plan.pendientes[0]).toMatchObject({ insumoId: 'borrado', motivo: 'El insumo no existe en el catálogo' });
  });
});
