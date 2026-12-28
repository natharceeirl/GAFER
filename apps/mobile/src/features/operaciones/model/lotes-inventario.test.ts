import { describe, it, expect } from 'vitest';
import { avisoLote, buscarLoteInventario, loteSugerido, loteUnicoVigente } from './lotes-inventario';

const HOY = '2026-12-28';
const lote = (numero: string, fechaVencimiento?: string) => ({
  lote: numero,
  cantidadDisponible: 5,
  unidadMedida: 'BLOQUE',
  ...(fechaVencimiento ? { fechaVencimiento } : {}),
});

describe('lotes del inventario sin conexión (D2a-2)', () => {
  it('busca el lote sin distinguir mayúsculas ni espacios', () => {
    expect(buscarLoteInventario(' l-01 ', [lote('L-01')])?.lote).toBe('L-01');
    expect(buscarLoteInventario('L-02', [lote('L-01')])).toBeUndefined();
    expect(buscarLoteInventario('', [lote('L-01')])).toBeUndefined();
  });

  it('elige solo el único lote vigente; vencido o con varios no elige', () => {
    expect(loteUnicoVigente([lote('L-01', '2027-03-31')], HOY)).toEqual({ lote: 'L-01', vencimiento: '2027-03-31' });
    expect(loteUnicoVigente([lote('L-01')], HOY)).toEqual({ lote: 'L-01' });
    expect(loteUnicoVigente([lote('L-01', '2026-12-27')], HOY)).toBeUndefined();
    expect(loteUnicoVigente([lote('L-01'), lote('L-02')], HOY)).toBeUndefined();
    expect(loteUnicoVigente(undefined, HOY)).toBeUndefined();
  });

  it('propone el lote previo solo si sigue en inventario y vigente, o si no hay inventario descargado', () => {
    const previo = { lote: 'L-01', vencimiento: '2027-01-31' };
    expect(loteSugerido(undefined, previo, HOY)).toEqual(previo);
    expect(loteSugerido([lote('L-01', '2027-02-28'), lote('L-02')], previo, HOY)).toEqual({ lote: 'L-01', vencimiento: '2027-02-28' });
    expect(loteSugerido([lote('L-03'), lote('L-02')], previo, HOY)).toBeUndefined();
    expect(loteSugerido([lote('L-01', '2026-01-01'), lote('L-02')], previo, HOY)).toBeUndefined();
  });

  it('avisa si el lote no existe en el inventario o está vencido', () => {
    const inventario = [lote('L-01', '2027-03-31'), lote('L-VIEJO', '2026-06-30')];
    expect(avisoLote('L-01', undefined, inventario, HOY)).toBeNull();
    expect(avisoLote('L-99', undefined, inventario, HOY)).toBe('NO_EXISTE');
    expect(avisoLote('L-VIEJO', undefined, inventario, HOY)).toBe('VENCIDO');
    // Sin inventario descargado solo se revisa la fecha escrita.
    expect(avisoLote('L-99', '2026-01-01', undefined, HOY)).toBe('VENCIDO');
    expect(avisoLote('L-99', '2027-01-01', undefined, HOY)).toBeNull();
    expect(avisoLote('', undefined, inventario, HOY)).toBeNull();
  });

  it('una lista vacía es «sin lotes con stock»: avisa y no propone el de la última visita; undefined es «sin descargar»', () => {
    const previo = { lote: 'L-01', vencimiento: '2027-01-31' };
    expect(loteSugerido([], previo, HOY)).toBeUndefined();
    expect(avisoLote('L-01', '2027-01-31', [], HOY)).toBe('SIN_STOCK');
    expect(avisoLote('', undefined, [], HOY)).toBe('SIN_STOCK');
    expect(avisoLote('L-01', '2026-01-31', [], HOY)).toBe('VENCIDO');
    expect(avisoLote('', undefined, undefined, HOY)).toBeNull();
  });
});
