import { describe, expect, it } from 'vitest';
import {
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
          codigoCorto: 'KALLPA',
          razonSocial: 'Kallpa Energía S.A.',
          ultimoServicio: '2026-11-20',
          proximaVisita: null,
          proximoVencimiento: '2026-12-20',
          visitasProgramadas: 4,
          visitasEjecutadas: 3,
          cumplimiento: 75,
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
