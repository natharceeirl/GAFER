import { describe, expect, it } from 'vitest';
import { EstadoCampoSchema, InsumoAgendaSchema, ServicioAtencionSchema, VisitaAgendaSchema, VisitaProgramadaSchema } from './visita';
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

const servicio = {
  servicioId: visita.servicioId,
  tipoServicio: 'DSF',
  requiereCertificado: false,
  insumosAutorizados: [],
  dosisReferencial: {},
  equiposAutorizados: [],
};
const agenda = {
  ...visita,
  ...servicio,
  clienteRazonSocial: 'Cliente S.A.',
  sedeNombre: 'PLANTA',
  sedeDireccion: 'Av. 1',
  servicioTipo: 'DRT',
  tipoServicio: 'DRT',
  tecnicoTitularNombre: null,
};

describe('Observaciones del servicio en la agenda y en la atención en sede (spec §7.3)', () => {
  it('la visita de la agenda las trae opcionales (agendas guardadas antes no las tienen)', () => {
    expect(VisitaAgendaSchema.safeParse(agenda).success).toBe(true);
    expect(VisitaAgendaSchema.parse({ ...agenda, servicioObservaciones: 'Ingreso por puerta 3' }).servicioObservaciones).toBe('Ingreso por puerta 3');
    expect(VisitaAgendaSchema.safeParse({ ...agenda, servicioObservaciones: null }).success).toBe(true);
  });

  it('el servicio atendible en sede también', () => {
    expect(ServicioAtencionSchema.safeParse(servicio).success).toBe(true);
    expect(ServicioAtencionSchema.parse({ ...servicio, observaciones: 'Coordinar' }).observaciones).toBe('Coordinar');
  });
});

describe('Lotes y sugerencias para el trabajo sin conexión', () => {
  const insumo = {
    insumoId: '55555555-5555-4555-8555-555555555555',
    nombreComercial: 'Insumo de prueba',
    principioActivo: 'Principio activo',
    dosisReferencial: '5 ml/L',
    unidadMedida: 'L',
  };
  const lotesDisponibles = [{ lote: 'L-01', cantidadDisponible: 2.5, unidadMedida: 'L' }];
  const ultimaVisita = {
    fecha: '2026-10-01',
    areas: 'Almacén',
    metodos: ['Aspersión'],
    equipos: ['66666666-6666-4666-8666-666666666666'],
  };

  it('acepta un insumo anterior y conserva los lotes cuando se incluyen', () => {
    expect(InsumoAgendaSchema.parse(insumo)).toEqual(insumo);
    expect(InsumoAgendaSchema.parse({ ...insumo, lotesDisponibles }).lotesDisponibles).toEqual(lotesDisponibles);
  });

  it('conserva el vencimiento válido o nulo de un lote y rechaza una fecha inválida', () => {
    const lote = lotesDisponibles[0];
    const actualizado = {
      ...insumo,
      lotesDisponibles: [
        { ...lote, fechaVencimiento: '2027-02-28' },
        { ...lote, lote: 'L-02', fechaVencimiento: null },
      ],
    };
    expect(InsumoAgendaSchema.parse(actualizado)).toEqual(actualizado);
    esperarFallaEn(
      InsumoAgendaSchema,
      { ...insumo, lotesDisponibles: [{ ...lote, fechaVencimiento: '2027-02-30' }] },
      'lotesDisponibles.0.fechaVencimiento',
    );
  });

  describe.each([
    { nombre: 'VisitaAgendaSchema', esquema: VisitaAgendaSchema, dato: agenda },
    { nombre: 'ServicioAtencionSchema', esquema: ServicioAtencionSchema, dato: servicio },
  ])('$nombre', ({ esquema, dato }) => {
    it('acepta datos de caché sin lotes ni última visita', () => {
      const guardado = { ...dato, insumosAutorizados: [insumo] };
      expect(esquema.parse(guardado)).toEqual(guardado);
    });

    it('conserva los lotes y la última visita', () => {
      const actualizado = { ...dato, insumosAutorizados: [{ ...insumo, lotesDisponibles }], ultimaVisita };
      expect(esquema.parse(actualizado)).toEqual(actualizado);
    });

    it('acepta null o una última visita sin áreas y completa las listas cuando faltan', () => {
      expect(esquema.parse({ ...dato, ultimaVisita: null }).ultimaVisita).toBeNull();
      expect(esquema.parse({ ...dato, ultimaVisita: { fecha: ultimaVisita.fecha } }).ultimaVisita).toEqual({
        fecha: ultimaVisita.fecha,
        metodos: [],
        equipos: [],
      });
    });

    it('rechaza una fecha inválida o un equipo que no es UUID', () => {
      esperarFallaEn(esquema, { ...dato, ultimaVisita: { ...ultimaVisita, fecha: '2026-02-30' } }, 'ultimaVisita.fecha');
      esperarFallaEn(esquema, { ...dato, ultimaVisita: { ...ultimaVisita, equipos: ['equipo-1'] } }, 'ultimaVisita.equipos.0');
    });
  });
});
