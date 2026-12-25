import { describe, expect, it } from 'vitest';
import { EstadoCampoSchema, ServicioAtencionSchema, VisitaAgendaSchema, VisitaProgramadaSchema } from './visita';
import { esperarFallaEn } from './pruebas';

const visita = {
  id: '11111111-1111-1111-1111-111111111111',
  fecha: '2026-10-05',
  hora: '08:30',
  clienteId: '22222222-2222-2222-2222-222222222222',
  proyectoId: '33333333-3333-3333-3333-333333333333',
  servicioId: '44444444-4444-4444-4444-444444444444',
  tecnicoTitularId: null,
  observaciones: '',
  estadoCampo: 'PENDIENTE',
};

describe('VisitaProgramadaSchema (Spec §8.1, decisión C12)', () => {
  it('acepta una visita sin técnico titular', () => expect(VisitaProgramadaSchema.safeParse(visita).success).toBe(true));
  it('acepta una visita con técnico titular', () => {
    expect(VisitaProgramadaSchema.safeParse({ ...visita, tecnicoTitularId: '55555555-5555-5555-5555-555555555555' }).success).toBe(true);
  });
  it('rechaza fecha, hora y titular mal formados', () => {
    esperarFallaEn(VisitaProgramadaSchema, { ...visita, fecha: '05/10/2026' }, 'fecha');
    esperarFallaEn(VisitaProgramadaSchema, { ...visita, hora: '25:00' }, 'hora');
    esperarFallaEn(VisitaProgramadaSchema, { ...visita, tecnicoTitularId: 't1' }, 'tecnicoTitularId');
  });
  it('rechaza un estado de campo desconocido', () => esperarFallaEn(VisitaProgramadaSchema, { ...visita, estadoCampo: 'CERRADA' }, 'estadoCampo'));
});

describe('EstadoCampoSchema', () => {
  it('cubre los tres estados que llegan desde la app', () => {
    expect(EstadoCampoSchema.options).toEqual(['PENDIENTE', 'EN_CURSO', 'EN_REVISION']);
  });
});

describe('Observaciones del servicio en la agenda y en la atención en sede (spec §7.3)', () => {
  const agenda = {
    ...visita,
    clienteRazonSocial: 'Cliente S.A.',
    sedeNombre: 'PLANTA',
    sedeDireccion: 'Av. 1',
    servicioTipo: 'DRT',
    tipoServicio: 'DRT',
    requiereCertificado: false,
    insumosAutorizados: [],
    dosisReferencial: {},
    equiposAutorizados: [],
    tecnicoTitularNombre: null,
  };

  it('la visita de la agenda las trae opcionales (agendas guardadas antes no las tienen)', () => {
    expect(VisitaAgendaSchema.safeParse(agenda).success).toBe(true);
    expect(VisitaAgendaSchema.parse({ ...agenda, servicioObservaciones: 'Ingreso por puerta 3' }).servicioObservaciones).toBe('Ingreso por puerta 3');
    expect(VisitaAgendaSchema.safeParse({ ...agenda, servicioObservaciones: null }).success).toBe(true);
  });

  it('el servicio atendible en sede también', () => {
    const servicio = { servicioId: visita.servicioId, tipoServicio: 'DSF', requiereCertificado: false, insumosAutorizados: [], dosisReferencial: {}, equiposAutorizados: [] };
    expect(ServicioAtencionSchema.safeParse(servicio).success).toBe(true);
    expect(ServicioAtencionSchema.parse({ ...servicio, observaciones: 'Coordinar' }).observaciones).toBe('Coordinar');
  });
});
