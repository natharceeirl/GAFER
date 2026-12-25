import { describe, expect, it } from 'vitest';
import {
  AlertasInventarioResponseSchema,
  EntradaStockSchema,
  MovimientosFiltroSchema,
  StockInventarioResponseSchema,
  UmbralStockSchema,
} from './inventario';
import { esperarFallaEn } from './pruebas';

const INSUMO = '44444444-4444-4444-8444-444444444444';
const INSPECCION = '55555555-5555-4555-8555-555555555555';

describe('EntradaStockSchema (GAF-80)', () => {
  const entrada = { insumoId: INSUMO, lote: 'l-2600', cantidad: 10.5, fecha: '2026-12-03', proveedor: '  Distribuidora Demo  ' };

  it('acepta una entrada completa: el lote se guarda en mayúsculas y el proveedor sin espacios sobrantes', () => {
    expect(EntradaStockSchema.parse(entrada)).toEqual({ ...entrada, lote: 'L-2600', proveedor: 'Distribuidora Demo' });
  });

  it('exige insumo, lote, cantidad positiva, fecha válida y proveedor', () => {
    esperarFallaEn(EntradaStockSchema, { ...entrada, insumoId: 'x' }, 'insumoId');
    esperarFallaEn(EntradaStockSchema, { ...entrada, lote: '  ' }, 'lote');
    esperarFallaEn(EntradaStockSchema, { ...entrada, cantidad: 0 }, 'cantidad');
    esperarFallaEn(EntradaStockSchema, { ...entrada, cantidad: -2 }, 'cantidad');
    esperarFallaEn(EntradaStockSchema, { ...entrada, fecha: '2026-02-30' }, 'fecha');
    esperarFallaEn(EntradaStockSchema, { ...entrada, proveedor: '' }, 'proveedor');
  });

  it('admite como máximo 3 decimales en la cantidad (NUMERIC(14, 3))', () => {
    expect(EntradaStockSchema.safeParse({ ...entrada, cantidad: 1.125 }).success).toBe(true);
    esperarFallaEn(EntradaStockSchema, { ...entrada, cantidad: 1.1255 }, 'cantidad');
  });
});

describe('UmbralStockSchema (GAF-79)', () => {
  it('acepta cero o un número positivo, y null para quitar el umbral', () => {
    expect(UmbralStockSchema.parse({ umbralMinimo: 0 })).toEqual({ umbralMinimo: 0 });
    expect(UmbralStockSchema.parse({ umbralMinimo: 5.5 })).toEqual({ umbralMinimo: 5.5 });
    expect(UmbralStockSchema.parse({ umbralMinimo: null })).toEqual({ umbralMinimo: null });
  });

  it('rechaza un umbral negativo o ausente', () => {
    esperarFallaEn(UmbralStockSchema, { umbralMinimo: -1 }, 'umbralMinimo');
    esperarFallaEn(UmbralStockSchema, {}, 'umbralMinimo');
  });
});

describe('MovimientosFiltroSchema', () => {
  it('convierte el límite que llega como texto y usa 50 por defecto', () => {
    expect(MovimientosFiltroSchema.parse({})).toEqual({ limit: 50 });
    expect(MovimientosFiltroSchema.parse({ insumoId: INSUMO, limit: '10' })).toEqual({ insumoId: INSUMO, limit: 10 });
    esperarFallaEn(MovimientosFiltroSchema, { limit: '500' }, 'limit');
  });
});

describe('respuestas de inventario', () => {
  it('el stock admite cantidades negativas (consumo mayor a lo registrado) y umbral sin definir', () => {
    const r = StockInventarioResponseSchema.parse({
      items: [
        {
          insumoId: INSUMO,
          nombreComercial: 'Producto Demo',
          unidadMedida: 'L',
          cantidadDisponible: -1.5,
          umbralMinimo: null,
          bajoUmbral: false,
          stockInsuficiente: true,
          ultimoMovimiento: null,
        },
      ],
    });
    expect(r.items[0].cantidadDisponible).toBe(-1.5);
    expect(r.items[0].stockInsuficiente).toBe(true);
  });

  it('el stock insuficiente es una alerta propia con lo que falta registrar', () => {
    const r = AlertasInventarioResponseSchema.parse({
      total: 1,
      items: [
        { tipo: 'STOCK_INSUFICIENTE', insumoId: INSUMO, nombreComercial: 'Gel Demo', unidadMedida: 'G', cantidadDisponible: -180, faltante: 180 },
      ],
    });
    expect(r.items[0]).toMatchObject({ tipo: 'STOCK_INSUFICIENTE', faltante: 180 });
  });

  it('las alertas distinguen stock bajo y consumos sin conversión de unidad', () => {
    const r = AlertasInventarioResponseSchema.parse({
      total: 2,
      items: [
        { tipo: 'STOCK_BAJO', insumoId: INSUMO, nombreComercial: 'Producto Demo', unidadMedida: 'KG', cantidadDisponible: 2, umbralMinimo: 3 },
        {
          tipo: 'CONSUMO_SIN_CONVERSION',
          insumoId: INSUMO,
          nombreComercial: 'Producto Demo',
          unidadMedida: 'KG',
          inspeccionId: INSPECCION,
          lote: 'L-1',
          cantidadRegistrada: 30,
          unidadRegistrada: 'ml',
          motivo: 'La unidad ml no se puede convertir a KG',
          registradoEn: '2026-12-03T10:00:00.000Z',
        },
      ],
    });
    expect(r.items.map((a) => a.tipo)).toEqual(['STOCK_BAJO', 'CONSUMO_SIN_CONVERSION']);
  });
});
