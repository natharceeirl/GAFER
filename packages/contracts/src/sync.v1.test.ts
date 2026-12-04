import { describe, it, expect } from 'vitest';
import {
  OperacionSyncSchema,
  LoteSyncRequestSchema,
  LoteSyncResponseSchema,
  PayloadEstacionSyncSchema,
} from './sync.v1';

describe('Contrato sync.v1 (GAP-05)', () => {
  it('valida una operacion individual de estacion correctamente', () => {
    const operacionValida = {
      operationId: '11111111-1111-1111-1111-111111111111',
      tipo: 'REGISTRO_ESTACION',
      agregadoId: '22222222-2222-2222-2222-222222222222',
      actorId: '33333333-3333-3333-3333-333333333333',
      clienteTimestamp: '2026-09-20T18:00:00.000Z',
      payload: {
        estacionId: '44444444-4444-4444-4444-444444444444',
        numeroEstacion: 1,
        huboConsumo: true,
        colorIcono: 'ROJO',
        colorAura: 'VERDE',
      },
    };

    expect(() => OperacionSyncSchema.parse(operacionValida)).not.toThrow();
    expect(() => PayloadEstacionSyncSchema.parse(operacionValida.payload)).not.toThrow();
  });

  it('rechaza una operacion con operationId que no sea UUID', () => {
    const operacionInvalida = {
      operationId: 'no-es-uuid',
      tipo: 'REGISTRO_ESTACION',
      agregadoId: '22222222-2222-2222-2222-222222222222',
      actorId: '33333333-3333-3333-3333-333333333333',
      clienteTimestamp: '2026-09-20T18:00:00.000Z',
      payload: {},
    };

    expect(() => OperacionSyncSchema.parse(operacionInvalida)).toThrow();
  });

  it('valida un lote de sincronizacion completo', () => {
    const lote = {
      inspeccionId: '22222222-2222-2222-2222-222222222222',
      operaciones: [
        {
          operationId: '11111111-1111-1111-1111-111111111111',
          tipo: 'REGISTRO_ESTACION',
          agregadoId: '22222222-2222-2222-2222-222222222222',
          actorId: '33333333-3333-3333-3333-333333333333',
          clienteTimestamp: '2026-09-20T18:00:00.000Z',
          payload: { numeroEstacion: 1 },
        },
      ],
    };

    expect(() => LoteSyncRequestSchema.parse(lote)).not.toThrow();
  });

  it('valida la respuesta del servidor para un lote procesado', () => {
    const respuesta = {
      inspeccionId: '22222222-2222-2222-2222-222222222222',
      procesadas: ['11111111-1111-1111-1111-111111111111'],
      omitidasIdempotentes: [],
      conflictos: [],
      serverReceivedAt: '2026-09-20T18:00:01.000Z',
    };

    expect(() => LoteSyncResponseSchema.parse(respuesta)).not.toThrow();
  });
});

describe('Contrato sync.v1: estaciones hacia el Mapa Murino (GAF-62)', () => {
  const base = { numeroEstacion: 3 };

  it('sigue aceptando el payload anterior, sin plano ni posición (compatible hacia atrás)', () => {
    expect(PayloadEstacionSyncSchema.safeParse({ ...base, estacionId: '44444444-4444-4444-4444-444444444444' }).success).toBe(true);
  });

  it('acepta planoId, posicion, tipoEstacion, retirada y los datos de la inspección de la estación', () => {
    const r = PayloadEstacionSyncSchema.safeParse({
      ...base,
      estacionId: '44444444-4444-4444-4444-444444444444',
      planoId: '55555555-5555-4555-8555-555555555555',
      posicion: { x: 120.5, y: 80 },
      tipoEstacion: 'TRAMPA_MECANICA',
      retirada: false,
      esInstalacion: false,
      tipoCebo: 'BLOQUE_10G',
      cantidadGramos: 20,
      lote: 'L-1',
      vencimiento: '2027-01-01',
      huboConsumo: true,
      porcentajeConsumo: 50,
      cantidadReposicion: 10,
      estadoFisico: 'BUENAS_CONDICIONES',
    });
    expect(r.success).toBe(true);
  });

  it('rechaza un planoId que no es UUID, una posición no finita o un tipo de estación desconocido', () => {
    const id = { estacionId: '44444444-4444-4444-4444-444444444444' };
    expect(PayloadEstacionSyncSchema.safeParse({ ...base, ...id, planoId: 'plano-1' }).success).toBe(false);
    expect(PayloadEstacionSyncSchema.safeParse({ ...base, ...id, posicion: { x: Infinity, y: 0 } }).success).toBe(false);
    expect(PayloadEstacionSyncSchema.safeParse({ ...base, ...id, tipoEstacion: 'JAULA' }).success).toBe(false);
  });

  it('GAF-102: acepta el tipo de dispositivo elegido y el estado de la planilla; sin ellos sigue siendo válido', () => {
    const id = { estacionId: '44444444-4444-4444-4444-444444444444' };
    const r = PayloadEstacionSyncSchema.safeParse({ ...base, ...id, tipoDispositivo: 'TRAMPA_GOMA', estadoEstacion: 'SIN_ACCESO' });
    expect(r.success).toBe(true);
    expect(PayloadEstacionSyncSchema.safeParse({ ...base, ...id, tipoEstacion: 'CEBO_RATICIDA' }).success).toBe(true);
  });

  it('GAF-102: la app no puede declarar una trampa sin especificar ni un estado desconocido', () => {
    const id = { estacionId: '44444444-4444-4444-4444-444444444444' };
    expect(PayloadEstacionSyncSchema.safeParse({ ...base, ...id, tipoDispositivo: 'TRAMPA_SIN_ESPECIFICAR' }).success).toBe(false);
    expect(PayloadEstacionSyncSchema.safeParse({ ...base, ...id, estadoEstacion: 'ROTA' }).success).toBe(false);
  });

  it('la respuesta puede informar el estado del mapa; sin él sigue siendo válida', () => {
    const respuesta = {
      inspeccionId: '22222222-2222-2222-2222-222222222222',
      procesadas: [],
      omitidasIdempotentes: [],
      conflictos: [],
      serverReceivedAt: '2026-09-20T18:00:00.000Z',
    };
    expect(LoteSyncResponseSchema.safeParse(respuesta).success).toBe(true);
    const conMapa = LoteSyncResponseSchema.safeParse({
      ...respuesta,
      mapa: { estado: 'PENDIENTE', visitaId: null, planos: [], motivos: ['Falta el plano'] },
    });
    expect(conMapa.success).toBe(true);
    expect(
      LoteSyncResponseSchema.safeParse({ ...respuesta, mapa: { estado: 'OTRO', visitaId: null, planos: [], motivos: [] } }).success,
    ).toBe(false);
  });
});
