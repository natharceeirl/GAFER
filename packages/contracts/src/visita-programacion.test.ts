import { describe, expect, it } from 'vitest';
import {
  OrigenVisitaSchema,
  TecnicosProgramablesResponseSchema,
  VisitaActualizacionSchema,
  VisitaProgramacionSchema,
  VisitaRegistroSchema,
  VisitasFiltroSchema,
  VisitasPaginaSchema,
} from './visita-programacion';
import { esperarFallaEn } from './pruebas';

const SERVICIO = '44444444-4444-4444-8444-444444444444';
const TECNICO = '55555555-5555-4555-8555-555555555555';

describe('VisitaRegistroSchema (GAF-72)', () => {
  const registro = { servicioId: SERVICIO, fecha: '2026-12-05', hora: '08:30' };

  it('acepta una visita sin técnico titular ni observaciones (decisión C12)', () => {
    expect(VisitaRegistroSchema.parse(registro)).toEqual(registro);
  });

  it('acepta titular y observaciones; recorta los espacios de las observaciones', () => {
    expect(VisitaRegistroSchema.parse({ ...registro, tecnicoTitularId: TECNICO, observaciones: '  Coordinar ingreso  ' })).toEqual({
      ...registro,
      tecnicoTitularId: TECNICO,
      observaciones: 'Coordinar ingreso',
    });
    expect(VisitaRegistroSchema.parse({ ...registro, tecnicoTitularId: null }).tecnicoTitularId).toBeNull();
  });

  it('rechaza una fecha que no existe en el calendario, una hora inválida, un servicio o un titular mal formados', () => {
    esperarFallaEn(VisitaRegistroSchema, { ...registro, fecha: '2026-02-30' }, 'fecha');
    esperarFallaEn(VisitaRegistroSchema, { ...registro, hora: '24:00' }, 'hora');
    esperarFallaEn(VisitaRegistroSchema, { ...registro, servicioId: 's1' }, 'servicioId');
    esperarFallaEn(VisitaRegistroSchema, { ...registro, tecnicoTitularId: 't1' }, 'tecnicoTitularId');
  });

  it('exige servicio, fecha y hora', () => {
    esperarFallaEn(VisitaRegistroSchema, { fecha: '2026-12-05', hora: '08:30' }, 'servicioId');
    esperarFallaEn(VisitaRegistroSchema, { servicioId: SERVICIO, hora: '08:30' }, 'fecha');
    esperarFallaEn(VisitaRegistroSchema, { servicioId: SERVICIO, fecha: '2026-12-05' }, 'hora');
  });

  it('limita las observaciones a 1000 caracteres', () => {
    esperarFallaEn(VisitaRegistroSchema, { ...registro, observaciones: 'x'.repeat(1001) }, 'observaciones');
  });
});

describe('VisitaActualizacionSchema (GAF-72)', () => {
  it('reprograma fecha y hora, asigna o quita el titular', () => {
    expect(VisitaActualizacionSchema.parse({ fecha: '2026-12-06', hora: '10:00' })).toEqual({ fecha: '2026-12-06', hora: '10:00' });
    expect(VisitaActualizacionSchema.parse({ tecnicoTitularId: TECNICO })).toEqual({ tecnicoTitularId: TECNICO });
    expect(VisitaActualizacionSchema.parse({ tecnicoTitularId: null })).toEqual({ tecnicoTitularId: null });
  });

  it('rechaza un cambio vacío', () => {
    expect(VisitaActualizacionSchema.safeParse({}).success).toBe(false);
  });

  it('rechaza una fecha inexistente', () => {
    esperarFallaEn(VisitaActualizacionSchema, { fecha: '2026-13-01' }, 'fecha');
  });
});

describe('VisitasFiltroSchema (GAF-72)', () => {
  it('pagina con 20 por defecto y convierte los textos de la URL', () => {
    expect(VisitasFiltroSchema.parse({})).toEqual({ limit: 20, offset: 0 });
    expect(VisitasFiltroSchema.parse({ limit: '50', offset: '10', sinTitular: 'true' })).toEqual({ limit: 50, offset: 10, sinTitular: true });
    expect(VisitasFiltroSchema.parse({ sinTitular: 'false' }).sinTitular).toBe(false);
  });

  it('acepta filtros por rango de fechas, servicio, sede, cliente y técnico', () => {
    const filtro = {
      desde: '2026-12-01',
      hasta: '2026-12-31',
      servicioId: SERVICIO,
      proyectoId: SERVICIO,
      clienteId: SERVICIO,
      tecnicoTitularId: TECNICO,
    };
    expect(VisitasFiltroSchema.parse(filtro)).toEqual({ ...filtro, limit: 20, offset: 0 });
  });

  it('rechaza un rango invertido y pedir a la vez un técnico y "sin titular"', () => {
    esperarFallaEn(VisitasFiltroSchema, { desde: '2026-12-31', hasta: '2026-12-01' }, 'hasta');
    esperarFallaEn(VisitasFiltroSchema, { tecnicoTitularId: TECNICO, sinTitular: 'true' }, 'sinTitular');
    esperarFallaEn(VisitasFiltroSchema, { desde: 'ayer' }, 'desde');
  });
});

describe('VisitaProgramacionSchema y la página (GAF-72)', () => {
  const visita = {
    id: '11111111-1111-4111-8111-111111111111',
    fecha: '2026-12-05',
    hora: '08:30',
    clienteId: '22222222-2222-4222-8222-222222222222',
    proyectoId: '33333333-3333-4333-8333-333333333333',
    servicioId: SERVICIO,
    tecnicoTitularId: null,
    observaciones: '',
    estadoCampo: 'PENDIENTE',
    clienteRazonSocial: 'Kappa Renovación S.A.',
    clienteCodigoCorto: 'KAPPA',
    sedeNombre: 'PLANTA_CHILCA',
    servicioTipo: 'DRT',
    tecnicoTitularNombre: null,
    editable: true,
    origen: 'PROGRAMADA',
  };

  it('acepta una visita con los nombres para mostrar y si aún se puede cambiar', () => {
    expect(VisitasPaginaSchema.parse({ items: [visita], total: 1 }).items[0]).toEqual(visita);
  });

  it('exige saber si la visita aún se puede cambiar', () => {
    const { editable: _omitido, ...sinEditable } = visita;
    esperarFallaEn(VisitaProgramacionSchema, sinEditable, 'editable');
  });

  it('distingue la visita programada de la atención en sede sin programar (GAF-114)', () => {
    expect(OrigenVisitaSchema.options).toEqual(['PROGRAMADA', 'ATENCION_EN_SEDE']);
    expect(VisitaProgramacionSchema.parse({ ...visita, origen: 'ATENCION_EN_SEDE' }).origen).toBe('ATENCION_EN_SEDE');
    esperarFallaEn(VisitaProgramacionSchema, { ...visita, origen: 'MANUAL' }, 'origen');
  });

  it('los técnicos programables traen id y nombre', () => {
    expect(TecnicosProgramablesResponseSchema.parse({ tecnicos: [{ id: TECNICO, nombreCompleto: 'Juan Perez' }] }).tecnicos).toHaveLength(1);
  });
});
