import { describe, it, expect } from 'vitest';
import {
  actualizarLotesDeInsumos,
  avisoLote,
  avisoSaldo,
  buscarLoteInventario,
  descontarUso,
  loteQueVencePrimero,
  loteSugerido,
  ordenarPorVencimiento,
  reemplazarLotesAgotados,
  textoSaldo,
} from './lotes-inventario';

const HOY = '2026-12-28';
const lote = (numero: string, fechaVencimiento?: string, cantidadDisponible = 5, unidadMedida = 'BLOQUE') => ({
  lote: numero,
  cantidadDisponible,
  unidadMedida,
  ...(fechaVencimiento ? { fechaVencimiento } : {}),
});

describe('lotes del inventario sin conexión (D2a-2)', () => {
  it('busca el lote sin distinguir mayúsculas ni espacios', () => {
    expect(buscarLoteInventario(' l-01 ', [lote('L-01')])?.lote).toBe('L-01');
    expect(buscarLoteInventario('L-02', [lote('L-01')])).toBeUndefined();
    expect(buscarLoteInventario('', [lote('L-01')])).toBeUndefined();
  });

  it('propone el vigente con saldo que vence primero, con su vencimiento', () => {
    const lotes = [lote('L-SIN'), lote('L-2028', '2028-01-31'), lote('L-VENCIDO', '2026-12-27'), lote('L-CERO', '2026-12-30', 0), lote('L-2027', '2027-03-31')];
    expect(loteQueVencePrimero(lotes, HOY)).toEqual({ lote: 'L-2027', vencimiento: '2027-03-31' });
    // El día del vencimiento todavía es utilizable.
    expect(loteQueVencePrimero([lote('L-HOY', HOY)], HOY)?.lote).toBe('L-HOY');
    expect(loteQueVencePrimero([lote('L-SIN')], HOY)).toEqual({ lote: 'L-SIN' });
    expect(loteQueVencePrimero([lote('L-VENCIDO', '2026-12-27')], HOY)).toBeUndefined();
    expect(loteQueVencePrimero(undefined, HOY)).toBeUndefined();
  });

  it('ordena: vigentes por vencimiento, sin fecha y vencidos al final', () => {
    const lotes = [lote('V', '2026-01-01'), lote('S'), lote('B', '2028-01-01'), lote('A', '2027-01-01')];
    expect(ordenarPorVencimiento(lotes, (l) => l.fechaVencimiento, HOY).map((l) => l.lote)).toEqual(['A', 'B', 'S', 'V']);
  });

  it('el lote de la última visita solo se propone si no hay inventario descargado', () => {
    const previo = { lote: 'L-02', vencimiento: '2028-01-31' };
    expect(loteSugerido(undefined, previo, HOY)).toEqual(previo);
    expect(loteSugerido([lote('L-02', '2028-01-31'), lote('L-01', '2027-02-28')], previo, HOY)).toEqual({ lote: 'L-01', vencimiento: '2027-02-28' });
    expect(loteSugerido([], previo, HOY)).toBeUndefined();
  });

  it('avisa si el lote no figura en el inventario o está vencido', () => {
    const inventario = [lote('L-01', '2027-03-31'), lote('L-VIEJO', '2026-06-30')];
    expect(avisoLote('L-01', undefined, inventario, HOY)).toBeNull();
    expect(avisoLote('L-99', undefined, inventario, HOY)).toBe('NO_EXISTE');
    expect(avisoLote('L-99', '2026-01-01', inventario, HOY)).toBe('VENCIDO');
    expect(avisoLote('L-VIEJO', undefined, inventario, HOY)).toBe('VENCIDO');
    // Sin inventario descargado solo se revisa la fecha escrita.
    expect(avisoLote('L-99', '2026-01-01', undefined, HOY)).toBe('VENCIDO');
    expect(avisoLote('L-99', '2027-01-01', undefined, HOY)).toBeNull();
    expect(avisoLote('', undefined, inventario, HOY)).toBeNull();
  });

  it('una lista vacía es «sin lotes con stock»; undefined es «sin descargar»', () => {
    expect(avisoLote('L-01', '2027-01-31', [], HOY)).toBe('SIN_STOCK');
    expect(avisoLote('', undefined, [], HOY)).toBe('SIN_STOCK');
    expect(avisoLote('L-01', '2026-01-31', [], HOY)).toBe('VENCIDO');
    expect(avisoLote('', undefined, undefined, HOY)).toBeNull();
  });

  it('avisa si lo usado supera el saldo, convirtiendo unidades; si no se pueden comparar, calla', () => {
    const lotes = [lote('L-KG', undefined, 2, 'KG'), lote('L-BL', undefined, 5)];
    expect(avisoSaldo('2500', 'g', 'L-KG', lotes)).toContain('supera el saldo de este lote (2 kg)');
    expect(avisoSaldo('2000', 'g', 'L-KG', lotes)).toBeNull();
    expect(avisoSaldo('5,5', 'bloque', 'l-bl', lotes)).toContain('5 bloques');
    expect(avisoSaldo('100', 'g', 'L-BL', lotes)).toBeNull();
    expect(avisoSaldo('100', 'bloque', 'OTRO', lotes)).toBeNull();
    expect(avisoSaldo('', 'bloque', 'L-BL', lotes)).toBeNull();
  });

  describe('actualizar los lotes de un servicio abierto', () => {
    const descarga = (lotes: ReturnType<typeof lote>[], actualizadoEn = '2026-12-28T12:00:00.000Z') => new Map([['i1', { lotes, actualizadoEn }]]);
    const insumo = { insumoId: 'i1', lote: 'L-01', vencimiento: '2027-03-31', lotesDisponibles: [lote('L-01', '2027-03-31')], lotesActualizadosEn: '2026-12-28T08:00:00.000Z' };

    it('refresca saldos y fecha sin cambiar el lote elegido, aunque ya no figure', () => {
      const [r] = actualizarLotesDeInsumos([insumo], descarga([lote('L-02', '2027-01-31')]), HOY);
      expect(r).toMatchObject({ lote: 'L-01', vencimiento: '2027-03-31', lotesActualizadosEn: '2026-12-28T12:00:00.000Z' });
      expect(r.lotesDisponibles?.map((l) => l.lote)).toEqual(['L-02']);
    });

    it('propone solo donde no hay lote; en DRT lo decide el cebo de la visita', () => {
      const vacio = { insumoId: 'i1', lote: '', vencimiento: '' };
      expect(actualizarLotesDeInsumos([vacio], descarga([lote('L-02', '2027-01-31')]), HOY)[0]).toMatchObject({ lote: 'L-02', vencimiento: '2027-01-31' });
      expect(actualizarLotesDeInsumos([vacio], descarga([lote('L-02')]), HOY, false)[0].lote).toBe('');
    });

    it('una descarga igual o más antigua no cambia nada (misma referencia)', () => {
      const lista = [insumo];
      expect(actualizarLotesDeInsumos(lista, descarga([], '2026-12-28T08:00:00.000Z'), HOY)).toBe(lista);
      expect(actualizarLotesDeInsumos(lista, new Map(), HOY)).toBe(lista);
    });
  });

  describe('saldo con lo que aún no se envía', () => {
    const lotes = [{ lote: 'L-KG', cantidadDisponible: 2, unidadMedida: 'KG' }, lote('L-BL')];

    it('convierte unidades, suma varios usos y no toca los demás lotes', () => {
      const r = descontarUso(lotes, [{ lote: ' l-kg ', cantidad: 500, unidad: 'g' }, { lote: 'L-KG', cantidad: 0.25, unidad: 'kg' }])!;
      expect(r[0]).toMatchObject({ cantidadDisponible: 1.25, sinEnviar: 0.75 });
      expect(r[1]).toBe(lotes[1]);
      expect(lotes[0].cantidadDisponible).toBe(2);
    });

    it('sin unidad usa la del lote; una unidad que no se puede comparar no resta', () => {
      expect(descontarUso(lotes, [{ lote: 'L-BL', cantidad: 2 }])![1].cantidadDisponible).toBe(3);
      expect(descontarUso(lotes, [{ lote: 'L-BL', cantidad: 200, unidad: 'g' }])![1]).toBe(lotes[1]);
    });

    it('sin uso devuelve la misma lista; sin inventario, undefined', () => {
      expect(descontarUso(lotes, undefined)).toBe(lotes);
      expect(descontarUso(undefined, [{ lote: 'x', cantidad: 1 }])).toBeUndefined();
    });

    it('el texto lo explica solo cuando hay algo sin enviar', () => {
      expect(textoSaldo({ cantidadDisponible: 30, unidadMedida: 'L', sinEnviar: 10 })).toBe('Saldo 30 L, con lo que aún no se envía');
      expect(textoSaldo({ cantidadDisponible: 30, unidadMedida: 'L' })).toBe('Saldo 30 L');
    });

    it('un lote propuesto que ya se agotó con lo no enviado se cambia solo si el producto no está aplicado', () => {
      const inv = [lote('L-1', '2027-01-31', 5), lote('L-2', '2027-06-30', 5)];
      const uso = new Map([['i1', [{ lote: 'L-1', cantidad: 5 }]]]);
      const ins = { insumoId: 'i1', aplicado: false, lote: 'L-1', vencimiento: '2027-01-31', cantidad: '', lotesDisponibles: inv };
      expect(reemplazarLotesAgotados([ins], uso, HOY)[0]).toMatchObject({ lote: 'L-2', vencimiento: '2027-06-30', lotesDisponibles: inv });
      const aplicado = [{ ...ins, aplicado: true }];
      expect(reemplazarLotesAgotados(aplicado, uso, HOY)).toBe(aplicado);
      const alcanza = [ins];
      expect(reemplazarLotesAgotados(alcanza, new Map([['i1', [{ lote: 'L-1', cantidad: 2 }]]]), HOY)).toBe(alcanza);
    });
  });
});
