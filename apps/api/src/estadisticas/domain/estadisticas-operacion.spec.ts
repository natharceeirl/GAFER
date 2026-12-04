import { ConsumoInsumosResponseSchema, ServiciosPorTipoResponseSchema } from '@gafer/contracts';
import { calcularConsumoInsumos, calcularServiciosPorTipo, LineaConsumo } from './estadisticas-operacion';

const CEROS = { DSF: 0, DSS: 0, DRT: 0, LRA: 0, LTG: 0, LTS: 0, LAM: 0 };
const PERIODO = { desde: '2026-09-15', hasta: '2026-11-30' };

describe('calcularServiciosPorTipo', () => {
  it('cuenta cada inspección ejecutada en el tipo de su servicio y en el mes de su ejecución', () => {
    const r = calcularServiciosPorTipo(
      [
        { fecha: '2026-09-20', tipo: 'DRT' },
        { fecha: '2026-11-02', tipo: 'DRT' },
        { fecha: '2026-11-30', tipo: 'DSF' },
        { fecha: '2026-11-05', tipo: 'DRT' },
      ],
      PERIODO,
    );

    expect(ServiciosPorTipoResponseSchema.parse(r)).toEqual(r);
    expect(r.total).toBe(4);
    expect(r.totales).toEqual({ ...CEROS, DRT: 3, DSF: 1 });
    expect(r.porMes).toEqual([
      { mes: '2026-09', total: 1, porTipo: { ...CEROS, DRT: 1 } },
      { mes: '2026-10', total: 0, porTipo: CEROS },
      { mes: '2026-11', total: 3, porTipo: { ...CEROS, DRT: 2, DSF: 1 } },
    ]);
  });

  it('sin inspecciones devuelve los meses del período en cero', () => {
    const r = calcularServiciosPorTipo([], { desde: '2026-11-01', hasta: '2026-11-30' });
    expect(r).toEqual({ desde: '2026-11-01', hasta: '2026-11-30', total: 0, totales: CEROS, porMes: [{ mes: '2026-11', total: 0, porTipo: CEROS }] });
  });
});

const CIPER = 'a1111111-1111-4111-8111-111111111111';
const GEL = 'a2222222-2222-4222-8222-222222222222';
const BLOQUE = 'a3333333-3333-4333-8333-333333333333';

function linea(parcial: Partial<LineaConsumo> & Pick<LineaConsumo, 'inspeccionId' | 'fecha'>): LineaConsumo {
  return { insumoId: CIPER, cantidad: 1, unidad: 'L', insumo: { nombre: 'Ciper 25 EC', unidad: 'L' }, ...parcial };
}

describe('calcularConsumoInsumos', () => {
  it('suma por mes en la unidad del insumo, convirtiendo ml a L y g a kg como el inventario', () => {
    const gel = { nombre: 'Gel Cucaracha', unidad: 'KG' as const };
    const r = calcularConsumoInsumos(
      [
        linea({ inspeccionId: 'i1', fecha: '2026-09-20', cantidad: 250, unidad: 'ml' }),
        linea({ inspeccionId: 'i1', fecha: '2026-09-20', cantidad: 0.5, unidad: 'L' }),
        linea({ inspeccionId: 'i2', fecha: '2026-11-03', cantidad: 1.5, unidad: null }),
        linea({ inspeccionId: 'i2', fecha: '2026-11-03', insumoId: GEL, insumo: gel, cantidad: 300, unidad: 'g' }),
      ],
      PERIODO,
    );

    expect(ConsumoInsumosResponseSchema.parse(r)).toEqual(r);
    expect(r.consumosSinConvertir).toBe(0);
    expect(r.insumos).toEqual([
      {
        insumoId: CIPER,
        nombre: 'Ciper 25 EC',
        unidad: 'L',
        inspecciones: 2,
        total: 2.25,
        porMes: [
          { mes: '2026-09', cantidad: 0.75 },
          { mes: '2026-10', cantidad: 0 },
          { mes: '2026-11', cantidad: 1.5 },
        ],
      },
      {
        insumoId: GEL,
        nombre: 'Gel Cucaracha',
        unidad: 'KG',
        inspecciones: 1,
        total: 0.3,
        porMes: [
          { mes: '2026-09', cantidad: 0 },
          { mes: '2026-10', cantidad: 0 },
          { mes: '2026-11', cantidad: 0.3 },
        ],
      },
    ]);
  });

  it('no suma lo que no se puede convertir y lo cuenta; ignora las líneas sin cantidad', () => {
    const r = calcularConsumoInsumos(
      [
        linea({ inspeccionId: 'i1', fecha: '2026-10-01', cantidad: 2, unidad: 'kg' }),
        linea({ inspeccionId: 'i1', fecha: '2026-10-01', cantidad: 1, unidad: 'galón' }),
        linea({ inspeccionId: 'i2', fecha: '2026-10-02', insumoId: 'desconocido', insumo: null, cantidad: 3, unidad: 'L' }),
        linea({ inspeccionId: 'i3', fecha: '2026-10-03', cantidad: null, unidad: 'L' }),
        linea({ inspeccionId: 'i3', fecha: '2026-10-03', cantidad: 0, unidad: 'L' }),
        linea({ inspeccionId: 'i3', fecha: '2026-10-03', cantidad: '4', unidad: 'L' }),
        linea({ inspeccionId: 'i4', fecha: '2026-10-04', insumoId: null, insumo: null, cantidad: 1, unidad: 'L' }),
      ],
      PERIODO,
    );

    expect(r.insumos).toEqual([]);
    expect(r.consumosSinConvertir).toBe(4);
  });

  it('ordena por las inspecciones que usaron cada insumo y luego por nombre', () => {
    const bloque = { nombre: 'Bloque raticida', unidad: 'BLOQUE' as const };
    const gel = { nombre: 'Abate gel', unidad: 'G' as const };
    const r = calcularConsumoInsumos(
      [
        linea({ inspeccionId: 'i1', fecha: '2026-10-01', cantidad: 9, unidad: 'L' }),
        linea({ inspeccionId: 'i2', fecha: '2026-10-02', insumoId: BLOQUE, insumo: bloque, cantidad: 4, unidad: 'bloques' }),
        linea({ inspeccionId: 'i3', fecha: '2026-10-03', insumoId: BLOQUE, insumo: bloque, cantidad: 6, unidad: 'bloque' }),
        linea({ inspeccionId: 'i3', fecha: '2026-10-03', insumoId: GEL, insumo: gel, cantidad: 5, unidad: 'g' }),
      ],
      PERIODO,
    );

    expect(r.insumos.map((i) => [i.nombre, i.inspecciones, i.total])).toEqual([
      ['Bloque raticida', 2, 10],
      ['Abate gel', 1, 5],
      ['Ciper 25 EC', 1, 9],
    ]);
  });
});
