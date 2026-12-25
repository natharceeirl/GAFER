import { describe, expect, it } from 'vitest';
import {
  ClientesSinServicioQuerySchema,
  ClientesSinServicioResponseSchema,
  ControlActividadesQuerySchema,
  ControlActividadesResponseSchema,
  ResumenClientesQuerySchema,
  ResumenClientesResponseSchema,
} from './estadisticas';
import { esperarFallaEn } from './pruebas';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const TECNICO = '55555555-5555-4555-8555-555555555555';

describe('ResumenClientesQuerySchema (GAF-71)', () => {
  it('acepta un período con fechas válidas', () => {
    expect(ResumenClientesQuerySchema.parse({ desde: '2026-11-01', hasta: '2026-11-30' })).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
  });

  it('exige ambas fechas del período', () => {
    esperarFallaEn(ResumenClientesQuerySchema, { hasta: '2026-11-30' }, 'desde');
    esperarFallaEn(ResumenClientesQuerySchema, { desde: '2026-11-01' }, 'hasta');
  });

  it('rechaza fechas inexistentes y un período invertido', () => {
    esperarFallaEn(ResumenClientesQuerySchema, { desde: '2026-02-30', hasta: '2026-03-01' }, 'desde');
    esperarFallaEn(ResumenClientesQuerySchema, { desde: '2026-11-30', hasta: '2026-11-01' }, 'hasta');
  });

  it('limita el período a un año (366 días) para acotar la consulta', () => {
    expect(ResumenClientesQuerySchema.safeParse({ desde: '2025-12-01', hasta: '2026-12-01' }).success).toBe(true);
    esperarFallaEn(ResumenClientesQuerySchema, { desde: '2025-01-01', hasta: '2026-12-01' }, 'hasta');
  });
});

describe('ControlActividadesQuerySchema (GAF-71)', () => {
  it('acepta el período con o sin técnico', () => {
    const periodo = { desde: '2026-11-01', hasta: '2026-11-30' };
    expect(ControlActividadesQuerySchema.parse(periodo)).toEqual(periodo);
    expect(ControlActividadesQuerySchema.parse({ ...periodo, tecnicoId: TECNICO })).toEqual({ ...periodo, tecnicoId: TECNICO });
  });

  it('rechaza un técnico mal formado y un período invertido', () => {
    esperarFallaEn(ControlActividadesQuerySchema, { desde: '2026-11-01', hasta: '2026-11-30', tecnicoId: 't1' }, 'tecnicoId');
    esperarFallaEn(ControlActividadesQuerySchema, { desde: '2026-11-30', hasta: '2026-11-01' }, 'hasta');
  });
});

describe('Respuestas de estadísticas (GAF-71)', () => {
  it('valida el resumen de clientes, con fechas y cumplimiento opcionales', () => {
    const respuesta = {
      desde: '2026-11-01',
      hasta: '2026-11-30',
      clientes: [
        {
          clienteId: CLIENTE,
          codigoCorto: 'KAPPA',
          razonSocial: 'Kappa Energía S.A.',
          ultimoServicio: '2026-11-20',
          proximaVisita: null,
          proximoVencimiento: '2026-12-20',
          visitasProgramadas: 4,
          visitasEjecutadas: 3,
          cumplimiento: 75,
          consumosRecientes: [],
        },
      ],
    };
    expect(ResumenClientesResponseSchema.parse(respuesta)).toEqual(respuesta);
    expect(
      ResumenClientesResponseSchema.safeParse({ ...respuesta, clientes: [{ ...respuesta.clientes[0], cumplimiento: 120 }] }).success,
    ).toBe(false);
  });

  it('valida el control de actividades; la fila sin titular no tiene técnico', () => {
    const fila = {
      tecnicoId: TECNICO,
      tecnicoNombre: 'Juan Perez Gomez',
      visitasProgramadas: 2,
      visitasEjecutadas: 2,
      cumplimiento: 100,
      inspeccionesCerradas: 3,
      inspeccionesAbiertas: 1,
    };
    const respuesta = {
      desde: '2026-11-01',
      hasta: '2026-11-30',
      tecnicos: [fila, { ...fila, tecnicoId: null, tecnicoNombre: null, cumplimiento: null, visitasProgramadas: 0, visitasEjecutadas: 0 }],
    };
    expect(ControlActividadesResponseSchema.parse(respuesta)).toEqual(respuesta);
  });
});

describe('Filtros por cliente, proyecto y tipo de servicio (spec §10.1 y §11)', () => {
  const periodo = { desde: '2026-11-01', hasta: '2026-11-30' };
  const PROYECTO = '77777777-7777-4777-8777-777777777777';

  it('el control de actividades acepta cliente, proyecto y tipo de servicio además del técnico', () => {
    const filtro = { ...periodo, tecnicoId: TECNICO, clienteId: CLIENTE, proyectoId: PROYECTO, tipoServicio: 'DRT' };
    expect(ControlActividadesQuerySchema.parse(filtro)).toEqual(filtro);
  });

  it('el control de actividades rechaza un cliente, un proyecto o un tipo de servicio inválidos', () => {
    esperarFallaEn(ControlActividadesQuerySchema, { ...periodo, clienteId: 'c1' }, 'clienteId');
    esperarFallaEn(ControlActividadesQuerySchema, { ...periodo, proyectoId: 'p1' }, 'proyectoId');
    esperarFallaEn(ControlActividadesQuerySchema, { ...periodo, tipoServicio: 'XYZ' }, 'tipoServicio');
  });

  it('el resumen de clientes acepta el tipo de servicio y rechaza uno desconocido', () => {
    expect(ResumenClientesQuerySchema.parse({ ...periodo, tipoServicio: 'DSF' })).toEqual({ ...periodo, tipoServicio: 'DSF' });
    esperarFallaEn(ResumenClientesQuerySchema, { ...periodo, tipoServicio: 'dsf' }, 'tipoServicio');
  });
});

describe('Consumos recientes del resumen de clientes (spec §11)', () => {
  const fila = {
    clienteId: CLIENTE,
    codigoCorto: 'KAPPA',
    razonSocial: 'Kappa Energía S.A.',
    ultimoServicio: '2026-11-20',
    proximaVisita: null,
    proximoVencimiento: null,
    visitasProgramadas: 0,
    visitasEjecutadas: 0,
    cumplimiento: null,
  };
  const consumo = { insumoId: 'a1111111-1111-4111-8111-111111111111', nombre: 'Cipermetrina 25 EC', unidad: 'L', cantidad: 1.25, inspecciones: 2 };

  it('cada cliente trae sus insumos más usados del período, en la unidad del insumo', () => {
    const respuesta = { desde: '2026-11-01', hasta: '2026-11-30', clientes: [{ ...fila, consumosRecientes: [consumo] }] };
    expect(ResumenClientesResponseSchema.parse(respuesta)).toEqual(respuesta);
  });

  it('rechaza cantidades negativas y más de 3 insumos por cliente', () => {
    const negativo = { desde: '2026-11-01', hasta: '2026-11-30', clientes: [{ ...fila, consumosRecientes: [{ ...consumo, cantidad: -1 }] }] };
    expect(ResumenClientesResponseSchema.safeParse(negativo).success).toBe(false);
    const cuatro = { desde: '2026-11-01', hasta: '2026-11-30', clientes: [{ ...fila, consumosRecientes: [consumo, consumo, consumo, consumo] }] };
    expect(ResumenClientesResponseSchema.safeParse(cuatro).success).toBe(false);
  });
});

describe('Clientes sin servicio en 90+ días (spec §10.1)', () => {
  it('acepta la consulta con o sin tipo de servicio', () => {
    expect(ClientesSinServicioQuerySchema.parse({})).toEqual({});
    expect(ClientesSinServicioQuerySchema.parse({ tipoServicio: 'LTG' })).toEqual({ tipoServicio: 'LTG' });
    esperarFallaEn(ClientesSinServicioQuerySchema, { tipoServicio: 'OTRO' }, 'tipoServicio');
  });

  it('valida la respuesta: días sin servicio y desde cuándo se cuentan', () => {
    const respuesta = {
      hoy: '2026-12-25',
      diasUmbral: 90,
      tipoServicio: null,
      clientes: [
        { clienteId: CLIENTE, codigoCorto: 'KAPPA', razonSocial: 'Kappa Energía S.A.', ultimoServicio: null, desde: '2026-08-01', dias: 146 },
      ],
    };
    expect(ClientesSinServicioResponseSchema.parse(respuesta)).toEqual(respuesta);
    expect(
      ClientesSinServicioResponseSchema.safeParse({ ...respuesta, clientes: [{ ...respuesta.clientes[0], dias: -1 }] }).success,
    ).toBe(false);
  });
});
