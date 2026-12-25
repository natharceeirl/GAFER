import { describe, expect, it } from 'vitest';
import {
  ConsumoInsumosResponseSchema,
  FiltroEstadisticasOperacionSchema,
  ServiciosPorTipoResponseSchema,
  type ConsumoInsumosResponse,
  type ServiciosPorTipoResponse,
} from './estadisticas-operacion';
import { esperarFallaEn } from './pruebas';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const PROYECTO = '77777777-7777-4777-8777-777777777777';
const TECNICO = 'b1111111-1111-4111-8111-111111111111';
const INSUMO = 'a1111111-1111-4111-8111-111111111111';

const CEROS = { DSF: 0, DSS: 0, DRT: 0, LRA: 0, LTG: 0, LTS: 0, LAM: 0 };

function servicios(): ServiciosPorTipoResponse {
  return {
    desde: '2026-10-01',
    hasta: '2026-11-30',
    total: 3,
    totales: { ...CEROS, DRT: 2, DSF: 1 },
    porMes: [
      { mes: '2026-10', total: 1, porTipo: { ...CEROS, DRT: 1 } },
      { mes: '2026-11', total: 2, porTipo: { ...CEROS, DRT: 1, DSF: 1 } },
    ],
  };
}

function consumo(): ConsumoInsumosResponse {
  return {
    desde: '2026-10-01',
    hasta: '2026-11-30',
    insumos: [
      {
        insumoId: INSUMO,
        nombre: 'Cipermetrina 25 EC',
        unidad: 'L',
        inspecciones: 2,
        total: 1.25,
        porMes: [
          { mes: '2026-10', cantidad: 0.25 },
          { mes: '2026-11', cantidad: 1 },
        ],
      },
    ],
    consumosSinConvertir: 1,
  };
}

describe('FiltroEstadisticasOperacionSchema', () => {
  it('acepta el período con o sin cliente, sede y técnico', () => {
    const periodo = { desde: '2026-11-01', hasta: '2026-11-30' };
    expect(FiltroEstadisticasOperacionSchema.parse(periodo)).toEqual(periodo);
    const completo = { ...periodo, clienteId: CLIENTE, proyectoId: PROYECTO, tecnicoId: TECNICO };
    expect(FiltroEstadisticasOperacionSchema.parse(completo)).toEqual(completo);
  });

  it('exige un período válido de hasta 366 días, como las demás estadísticas', () => {
    esperarFallaEn(FiltroEstadisticasOperacionSchema, { hasta: '2026-11-30' }, 'desde');
    esperarFallaEn(FiltroEstadisticasOperacionSchema, { desde: '2026-11-30', hasta: '2026-11-01' }, 'hasta');
    esperarFallaEn(FiltroEstadisticasOperacionSchema, { desde: '2025-01-01', hasta: '2026-12-01' }, 'hasta');
  });

  it('rechaza un cliente, una sede o un técnico mal formados', () => {
    const periodo = { desde: '2026-11-01', hasta: '2026-11-30' };
    esperarFallaEn(FiltroEstadisticasOperacionSchema, { ...periodo, clienteId: 'c1' }, 'clienteId');
    esperarFallaEn(FiltroEstadisticasOperacionSchema, { ...periodo, proyectoId: 'p1' }, 'proyectoId');
    esperarFallaEn(FiltroEstadisticasOperacionSchema, { ...periodo, tecnicoId: 't1' }, 'tecnicoId');
  });

  it('acepta el tipo de servicio (spec §10.1: consumo de insumos por tipo de servicio) y rechaza uno desconocido', () => {
    const filtro = { desde: '2026-10-01', hasta: '2026-11-30', tipoServicio: 'LTG' };
    expect(FiltroEstadisticasOperacionSchema.parse(filtro)).toEqual(filtro);
    esperarFallaEn(FiltroEstadisticasOperacionSchema, { ...filtro, tipoServicio: 'ABC' }, 'tipoServicio');
  });
});

describe('ServiciosPorTipoResponseSchema', () => {
  it('acepta los totales y los meses con un conteo por cada tipo de servicio', () => {
    expect(ServiciosPorTipoResponseSchema.parse(servicios())).toEqual(servicios());
  });

  it('rechaza conteos negativos, tipos faltantes y meses mal formados', () => {
    const negativo = servicios();
    negativo.totales.DRT = -1;
    expect(ServiciosPorTipoResponseSchema.safeParse(negativo).success).toBe(false);
    const faltante = servicios() as unknown as { totales: Record<string, number> };
    delete faltante.totales.LAM;
    expect(ServiciosPorTipoResponseSchema.safeParse(faltante).success).toBe(false);
    const mes = servicios();
    mes.porMes[0].mes = '2026-13';
    expect(ServiciosPorTipoResponseSchema.safeParse(mes).success).toBe(false);
  });
});

describe('ConsumoInsumosResponseSchema', () => {
  it('acepta el consumo mensual de cada insumo en su unidad', () => {
    expect(ConsumoInsumosResponseSchema.parse(consumo())).toEqual(consumo());
  });

  it('rechaza cantidades negativas y unidades fuera del catálogo', () => {
    const negativo = consumo();
    negativo.insumos[0].porMes[0].cantidad = -0.5;
    expect(ConsumoInsumosResponseSchema.safeParse(negativo).success).toBe(false);
    const unidad = consumo() as unknown as { insumos: Array<{ unidad: string }> };
    unidad.insumos[0].unidad = 'GALON';
    expect(ConsumoInsumosResponseSchema.safeParse(unidad).success).toBe(false);
  });
});
