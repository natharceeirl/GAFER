import { describe, expect, it } from 'vitest';
import { EstadisticasDrtQuerySchema, EstadisticasDrtResponseSchema, type EstadisticasDrtResponse } from './estadisticas-drt';
import { esperarFallaEn } from './pruebas';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const PROYECTO = '77777777-7777-4777-8777-777777777777';
const INSPECCION = '33333333-3333-4333-8333-333333333333';

const ESTACIONES = { puntosControl: 10, sinMovimiento: 6, conConsumo: 2, sinAcceso: 1, extraviadas: 1 };
const CEBO = { ceboColocadoGramos: 200, ceboConsumidoGramos: 30, ceboRepuestoGramos: 30 };

function respuesta(): EstadisticasDrtResponse {
  return {
    desde: '2026-10-01',
    hasta: '2026-11-30',
    situacionActual: { inspecciones: 1, ...ESTACIONES, trampasActivadas: 2 },
    ultimasInspecciones: [
      {
        inspeccionId: INSPECCION,
        codigoInspeccion: 'INS-001',
        fecha: '2026-11-10',
        proyectoId: PROYECTO,
        proyectoNombre: 'Planta',
        clienteCodigoCorto: 'QA1',
        ...ESTACIONES,
        trampasActivadas: 2,
        especiesDetectadas: ['MUS_MUSCULUS'],
        ...CEBO,
      },
    ],
    resumenMensual: [
      { mes: '2026-10', inspecciones: 0, puntosControl: 0, sinMovimiento: 0, conConsumo: 0, sinAcceso: 0, extraviadas: 0, trampasActivadas: 0, inspeccionesConRoedores: 0 },
      { mes: '2026-11', inspecciones: 1, ...ESTACIONES, trampasActivadas: 2, inspeccionesConRoedores: 1 },
    ],
    consumoMensualCebo: [
      { mes: '2026-10', ceboColocadoGramos: 0, ceboConsumidoGramos: 0, ceboRepuestoGramos: 0 },
      { mes: '2026-11', ...CEBO },
    ],
    porArea: [{ area: 'Almacén', ...ESTACIONES, ceboConsumidoGramos: 30 }, { area: null, ...ESTACIONES, ceboConsumidoGramos: 0 }],
    areasDisponibles: ['Almacén'],
  };
}

describe('EstadisticasDrtQuerySchema (GAF-106)', () => {
  it('acepta el período con o sin cliente, sede y área', () => {
    const periodo = { desde: '2026-11-01', hasta: '2026-11-30' };
    expect(EstadisticasDrtQuerySchema.parse(periodo)).toEqual(periodo);
    expect(EstadisticasDrtQuerySchema.parse({ ...periodo, clienteId: CLIENTE, proyectoId: PROYECTO, area: '  Almacén ' })).toEqual({
      ...periodo,
      clienteId: CLIENTE,
      proyectoId: PROYECTO,
      area: 'Almacén',
    });
  });

  it('exige un período válido de hasta 366 días, como las demás estadísticas', () => {
    esperarFallaEn(EstadisticasDrtQuerySchema, { hasta: '2026-11-30' }, 'desde');
    esperarFallaEn(EstadisticasDrtQuerySchema, { desde: '2026-11-30', hasta: '2026-11-01' }, 'hasta');
    esperarFallaEn(EstadisticasDrtQuerySchema, { desde: '2025-01-01', hasta: '2026-12-01' }, 'hasta');
  });

  it('rechaza un cliente o una sede mal formados y un área vacía', () => {
    const periodo = { desde: '2026-11-01', hasta: '2026-11-30' };
    esperarFallaEn(EstadisticasDrtQuerySchema, { ...periodo, clienteId: 'c1' }, 'clienteId');
    esperarFallaEn(EstadisticasDrtQuerySchema, { ...periodo, proyectoId: 'p1' }, 'proyectoId');
    esperarFallaEn(EstadisticasDrtQuerySchema, { ...periodo, area: '   ' }, 'area');
  });
});

describe('EstadisticasDrtResponseSchema (GAF-106)', () => {
  it('acepta los cuatro gráficos y el desglose por área', () => {
    expect(EstadisticasDrtResponseSchema.parse(respuesta())).toEqual(respuesta());
  });

  it('las métricas del acta completa son null cuando se filtra por área', () => {
    const r = respuesta();
    r.situacionActual.trampasActivadas = null;
    r.resumenMensual[1].inspeccionesConRoedores = null;
    expect(EstadisticasDrtResponseSchema.safeParse(r).success).toBe(true);
  });

  it('rechaza conteos negativos y meses mal formados', () => {
    const negativo = respuesta();
    negativo.situacionActual.conConsumo = -1;
    expect(EstadisticasDrtResponseSchema.safeParse(negativo).success).toBe(false);
    const mes = respuesta();
    mes.resumenMensual[0].mes = '2026-13';
    expect(EstadisticasDrtResponseSchema.safeParse(mes).success).toBe(false);
  });
});
