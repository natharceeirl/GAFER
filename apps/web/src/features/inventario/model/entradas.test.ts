import { describe, expect, it } from 'vitest';
import { aEntradaStock, formatearCantidad, puedeGestionarInventario, validarEntrada, validarUmbral, type DatosEntrada } from './entradas';

const INSUMO = '44444444-4444-4444-8444-444444444444';
const entrada: DatosEntrada = {
  insumoId: INSUMO,
  lote: ' l-2600 ',
  cantidad: '10.5',
  fecha: '2026-12-03',
  fechaVencimiento: '2028-02-29',
  proveedor: ' Distribuidora Demo ',
};

describe('permisos de inventario (decisión C5)', () => {
  it('solo el Administrador registra entradas y umbrales; el Supervisor consulta', () => {
    expect(puedeGestionarInventario('ADMINISTRADOR')).toBe(true);
    expect(puedeGestionarInventario('SUPERVISOR')).toBe(false);
  });
});

describe('validarEntrada', () => {
  it('acepta una entrada completa', () => {
    expect(validarEntrada(entrada)).toEqual({});
  });

  it('exige producto, lote, cantidad positiva, fecha, vencimiento y proveedor', () => {
    const e = validarEntrada({ insumoId: '', lote: ' ', cantidad: '0', fecha: '', fechaVencimiento: '', proveedor: '' });
    expect(Object.keys(e).sort()).toEqual(['cantidad', 'fecha', 'fechaVencimiento', 'insumoId', 'lote', 'proveedor']);
  });

  it('admite como máximo 3 decimales', () => {
    expect(validarEntrada({ ...entrada, cantidad: '1.2345' }).cantidad).toBe('Use como máximo 3 decimales.');
  });

  it('exige un vencimiento no vacío y acepta una fecha válida con espacios alrededor', () => {
    expect(validarEntrada({ ...entrada, fechaVencimiento: '   ' }).fechaVencimiento).toBe('Campo obligatorio.');
    expect(validarEntrada({ ...entrada, fechaVencimiento: ' 2028-02-29 ' })).toEqual({});
  });

  it.each(['2026-02-30', '2026-02-29', '2026-2-01', '01/02/2026'])('rechaza el vencimiento %s', (fechaVencimiento) => {
    expect(validarEntrada({ ...entrada, fechaVencimiento }).fechaVencimiento).toBe('Ingrese una fecha válida.');
  });
});

describe('aEntradaStock', () => {
  it('arma el cuerpo del API: cantidad numérica, lote en mayúsculas y textos sin espacios sobrantes', () => {
    expect(aEntradaStock(entrada)).toEqual({ insumoId: INSUMO, lote: 'L-2600', cantidad: 10.5, fecha: '2026-12-03', fechaVencimiento: '2028-02-29', proveedor: 'Distribuidora Demo' });
  });

  it('omite el vencimiento en blanco e incluye la fecha sin espacios si se proporciona', () => {
    expect(aEntradaStock({ ...entrada, fechaVencimiento: '   ' })).not.toHaveProperty('fechaVencimiento');
    expect(aEntradaStock({ ...entrada, fechaVencimiento: ' 2028-02-29 ' }).fechaVencimiento).toBe('2028-02-29');
  });
});

describe('validarUmbral', () => {
  it('vacío quita el umbral; un número no negativo lo fija', () => {
    expect(validarUmbral('')).toEqual({ ok: true, valor: null });
    expect(validarUmbral('5')).toEqual({ ok: true, valor: 5 });
    expect(validarUmbral('-1')).toEqual({ ok: false, error: 'Ingrese un número mayor o igual a 0.' });
  });
});

describe('formatearCantidad', () => {
  it('muestra hasta 3 decimales sin ceros sobrantes', () => {
    expect(formatearCantidad(9.5)).toBe('9.5');
    expect(formatearCantidad(-2)).toBe('-2');
    expect(formatearCantidad(1.23456)).toBe('1.235');
  });
});
