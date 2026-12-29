import { describe, expect, it } from 'vitest';
import {
  CerrarInspeccionSchema,
  ConsumoInsumoSchema,
  CrearInspeccionSchema,
  EstadoInspeccionSchema,
  InspeccionRegistradaSchema,
  InspeccionSchema,
  ObservacionInspeccionSchema,
  PorcentajeConsumoSchema,
  SolicitudCorreccionSchema,
  ResumenServicioTecnicoSchema,
  faltantesCeboDe,
} from './inspeccion';
import { esperarFallaEn } from './pruebas';

const id = '11111111-1111-1111-1111-111111111111';

describe('PorcentajeConsumoSchema (Spec Mapas §5.1)', () => {
  it.each([0, 25, 50, 75, 100])('acepta %i', (p) => expect(PorcentajeConsumoSchema.safeParse(p).success).toBe(true));
  it.each([-25, 10, 26, 101, 12.5, '50'])('rechaza %j', (p) => expect(PorcentajeConsumoSchema.safeParse(p).success).toBe(false));
});

describe('InspeccionRegistradaSchema (Spec Mapas §5.1)', () => {
  const base = {
    fecha: '2026-09-20',
    tipoCebo: 'Bloque parafinado',
    cantidadGramos: 20,
    lote: 'L-2026-04',
    vencimiento: '2027-04-30',
    huboConsumo: true,
    porcentajeConsumo: 50,
    cantidadReposicion: 20,
  };
  it('acepta una inspección con consumo', () => expect(InspeccionRegistradaSchema.safeParse(base).success).toBe(true));
  it('acepta una inspección sin consumo con estado físico y cantidad repuesta', () => {
    const { porcentajeConsumo: _p, cantidadReposicion: _c, ...sin } = base;
    expect(InspeccionRegistradaSchema.safeParse({ ...sin, huboConsumo: false, estadoFisico: 'MALAS_CONDICIONES', cantidadRepuesta: 20 }).success).toBe(true);
  });
  it('rechaza porcentaje fuera de los cinco valores, estado físico y cantidades inválidas', () => {
    esperarFallaEn(InspeccionRegistradaSchema, { ...base, porcentajeConsumo: 60 }, 'porcentajeConsumo');
    esperarFallaEn(InspeccionRegistradaSchema, { ...base, estadoFisico: 'ROTA' }, 'estadoFisico');
    esperarFallaEn(InspeccionRegistradaSchema, { ...base, cantidadGramos: -1 }, 'cantidadGramos');
    esperarFallaEn(InspeccionRegistradaSchema, { ...base, vencimiento: '2027-13-01' }, 'vencimiento');
  });
  it('conserva las observaciones del técnico sobre la estación (§5.6), recortadas', () => {
    const r = InspeccionRegistradaSchema.parse({ ...base, observaciones: '  Caja con humedad  ' });
    expect(r.observaciones).toBe('Caja con humedad');
    expect(InspeccionRegistradaSchema.parse(base).observaciones).toBeUndefined();
  });
  it('rechaza observaciones vacías', () => {
    esperarFallaEn(InspeccionRegistradaSchema, { ...base, observaciones: '   ' }, 'observaciones');
  });
});

describe('Trampas sin cebo (GAF-102)', () => {
  const sinCebo = { fecha: '2026-09-20', huboConsumo: true };
  it('el esquema acepta una inspección sin tipo de cebo, gramos, lote ni vencimiento', () => {
    expect(InspeccionRegistradaSchema.safeParse(sinCebo).success).toBe(true);
  });
  it('sigue rechazando un cebo, lote o vencimiento en blanco o inválido cuando se declara', () => {
    esperarFallaEn(InspeccionRegistradaSchema, { ...sinCebo, lote: '' }, 'lote');
    esperarFallaEn(InspeccionRegistradaSchema, { ...sinCebo, tipoCebo: '' }, 'tipoCebo');
    esperarFallaEn(InspeccionRegistradaSchema, { ...sinCebo, vencimiento: '2027-13-01' }, 'vencimiento');
  });
  it('el cebo raticida exige tipo de cebo, gramos, lote y vencimiento', () => {
    expect(faltantesCeboDe('CEBO_RATICIDA', {})).toEqual(['tipoCebo', 'cantidadGramos', 'lote', 'vencimiento']);
    expect(faltantesCeboDe('CEBO_RATICIDA', { tipoCebo: 'BLOQUE_10G', cantidadGramos: 0, lote: 'L-1', vencimiento: '2027-01-31' })).toEqual([]);
    expect(faltantesCeboDe('CEBO_RATICIDA', { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20 })).toEqual(['lote', 'vencimiento']);
    // Nadie la inspeccionó: no se puede declarar su cebo.
    expect(faltantesCeboDe('CEBO_RATICIDA', { estadoEstacion: 'SIN_ACCESO' })).toEqual([]);
    expect(faltantesCeboDe('CEBO_RATICIDA', { estadoEstacion: 'EXTRAVIADA' })).toEqual([]);
    expect(faltantesCeboDe('CEBO_RATICIDA', { estadoEstacion: 'SIN_ACTIVIDAD' })).toHaveLength(4);
  });
  it.each(['TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR'] as const)(
    'una %s no exige datos de cebo (el atrayente es opcional)',
    (tipo) => {
      expect(faltantesCeboDe(tipo, {})).toEqual([]);
      expect(faltantesCeboDe(tipo, { tipoCebo: 'NINGUNO' })).toEqual([]);
    },
  );
});

describe('EstadoInspeccionSchema', () => {
  it('no incluye ENVIADO, que es un estado del documento y no de la inspección', () => {
    expect(EstadoInspeccionSchema.options).toEqual(['BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO']);
  });
});

const inspeccion = {
  id,
  servicioId: '22222222-2222-2222-2222-222222222222',
  codigoInspeccion: 'GAFER-2026-KAPPA-001',
  estado: 'BORRADOR',
  versionSync: 1,
  fechaEjecucion: '2026-09-28',
  horaInicio: '08:00',
  horaFin: null,
  tecnicosParticipantes: [{ id: '33333333-3333-3333-3333-333333333333', nombre: 'Luis Quispe' }],
  snapshotCatalogos: {},
};

describe('InspeccionSchema (Spec §13)', () => {
  it('acepta una inspección en borrador', () => expect(InspeccionSchema.safeParse(inspeccion).success).toBe(true));
  it('rechaza versión de sincronización menor que 1 o fraccionaria', () => {
    esperarFallaEn(InspeccionSchema, { ...inspeccion, versionSync: 0 }, 'versionSync');
    esperarFallaEn(InspeccionSchema, { ...inspeccion, versionSync: 1.5 }, 'versionSync');
  });
  it('rechaza código vacío, fecha mal formada y técnico sin UUID', () => {
    esperarFallaEn(InspeccionSchema, { ...inspeccion, codigoInspeccion: '' }, 'codigoInspeccion');
    esperarFallaEn(InspeccionSchema, { ...inspeccion, fechaEjecucion: '28-09-2026' }, 'fechaEjecucion');
    esperarFallaEn(InspeccionSchema, { ...inspeccion, tecnicosParticipantes: [{ id: 't', nombre: 'Luis' }] }, 'tecnicosParticipantes.0.id');
  });
  it('rechaza estado desconocido', () => esperarFallaEn(InspeccionSchema, { ...inspeccion, estado: 'ENVIADO' }, 'estado'));
});

describe('CerrarInspeccionSchema (Spec §13)', () => {
  const consumo = { insumoId: id, dosisAplicada: '10 ml/L', lote: 'LOTE-2026-X', cantidadUtilizada: 2.5 };
  it('acepta un cierre sin nada adicional y uno completo', () => {
    expect(CerrarInspeccionSchema.safeParse({}).success).toBe(true);
    expect(CerrarInspeccionSchema.safeParse({ consumos: [consumo], equiposIds: [id], personalIds: [id] }).success).toBe(true);
  });
  it('rechaza cantidad utilizada de 0 (mínimo 0.01) y lote vacío', () => {
    esperarFallaEn(ConsumoInsumoSchema, { ...consumo, cantidadUtilizada: 0 }, 'cantidadUtilizada');
    expect(ConsumoInsumoSchema.safeParse({ ...consumo, cantidadUtilizada: 0.01 }).success).toBe(true);
    esperarFallaEn(ConsumoInsumoSchema, { ...consumo, lote: '' }, 'lote');
  });
  it('acepta opcionalmente el vencimiento del lote, la unidad y las zonas tratadas (GAF-108)', () => {
    const completo = { ...consumo, vencimiento: '2027-04-30', unidad: 'L', zonas: 'Almacén y perímetro' };
    expect(ConsumoInsumoSchema.parse(completo)).toEqual(completo);
    esperarFallaEn(ConsumoInsumoSchema, { ...consumo, vencimiento: '2027-13-01' }, 'vencimiento');
    esperarFallaEn(ConsumoInsumoSchema, { ...consumo, zonas: '' }, 'zonas');
    esperarFallaEn(ConsumoInsumoSchema, { ...consumo, unidad: '' }, 'unidad');
  });
  it('rechaza ids de equipo no UUID', () => esperarFallaEn(CerrarInspeccionSchema, { equiposIds: ['e1'] }, 'equiposIds.0'));
});

describe('CrearInspeccionSchema', () => {
  it('acepta el id de un servicio contratado', () => expect(CrearInspeccionSchema.safeParse({ servicioId: id }).success).toBe(true));
  it('rechaza un servicio ausente o sin formato UUID', () => {
    esperarFallaEn(CrearInspeccionSchema, {}, 'servicioId');
    esperarFallaEn(CrearInspeccionSchema, { servicioId: 's1' }, 'servicioId');
  });
  it('acepta opcionalmente la visita programada que se atiende', () => {
    expect(CrearInspeccionSchema.parse({ servicioId: id, visitaId: id })).toEqual({ servicioId: id, visitaId: id });
    expect(CrearInspeccionSchema.parse({ servicioId: id })).toEqual({ servicioId: id });
  });
  it('rechaza una visita sin formato UUID', () => esperarFallaEn(CrearInspeccionSchema, { servicioId: id, visitaId: 'v1' }, 'visitaId'));
});

describe('SolicitudCorreccionSchema (GAF-104)', () => {
  it('acepta un motivo válido con al menos 5 caracteres', () => {
    const res = SolicitudCorreccionSchema.safeParse({
      motivo: 'Se ingresó erróneamente la estación 12 en vez de la 14',
    });
    expect(res.success).toBe(true);
  });

  it('rechaza motivos vacíos, con solo espacios, menores a 5 o mayores a 500 caracteres', () => {
    esperarFallaEn(SolicitudCorreccionSchema, { motivo: '' }, 'motivo');
    esperarFallaEn(SolicitudCorreccionSchema, { motivo: '   ' }, 'motivo');
    esperarFallaEn(SolicitudCorreccionSchema, { motivo: 'hola' }, 'motivo');
    esperarFallaEn(SolicitudCorreccionSchema, { motivo: 'a'.repeat(501) }, 'motivo');
    expect(SolicitudCorreccionSchema.safeParse({ motivo: 'a'.repeat(500) }).success).toBe(true);
  });
});

describe('ResumenServicioTecnicoSchema (GAF-104)', () => {
  it('valida el resumen de un servicio cerrado para el técnico', () => {
    const resumen = {
      id,
      servicioId: '22222222-2222-2222-2222-222222222222',
      codigoInspeccion: 'GAFER-2026-KAPPA-001',
      estado: 'CERRADO',
      versionSync: 2,
      fechaEjecucion: '2026-09-28',
      horaInicio: '08:00',
      horaFin: '10:00',
      tecnicosParticipantes: [{ id: '33333333-3333-3333-3333-333333333333', nombre: 'Luis Quispe' }],
      puedeSolicitarCorreccion: true,
      clienteRazonSocial: 'ALICORP S.A.A.',
      sedeNombre: 'Planta Callao',
      servicioTipo: 'DESINSECTACION Y DESRATIZACION',
    };
    expect(ResumenServicioTecnicoSchema.safeParse(resumen).success).toBe(true);
  });

  it('rechaza horas con segundos (HH:mm:ss) y exige HH:mm o null', () => {
    const base = {
      id,
      servicioId: '22222222-2222-2222-2222-222222222222',
      codigoInspeccion: 'GAFER-2026-KAPPA-001',
      estado: 'CERRADO',
      versionSync: 2,
      fechaEjecucion: '2026-09-28',
      tecnicosParticipantes: [],
      puedeSolicitarCorreccion: true,
    };
    esperarFallaEn(ResumenServicioTecnicoSchema, { ...base, horaInicio: '08:30:00' }, 'horaInicio');
    esperarFallaEn(ResumenServicioTecnicoSchema, { ...base, horaFin: '10:15:00' }, 'horaFin');
    expect(ResumenServicioTecnicoSchema.safeParse({ ...base, horaInicio: null, horaFin: null }).success).toBe(true);
  });
});

describe('ObservacionInspeccionSchema (GAF-48: devolución al técnico)', () => {
  const observacion = {
    motivo: 'Falta la foto de la estación 12',
    fecha: '2026-12-02T15:30:00.000Z',
    autor: { usuario: 'SUP.UNO', rol: 'SUPERVISOR' },
    documentoId: '44444444-4444-4444-8444-444444444444',
    documentoCodigo: 'INFORME-KAPPA-001-2026',
  };
  it('acepta una observación completa', () => expect(ObservacionInspeccionSchema.safeParse(observacion).success).toBe(true));
  it('el informe observado aún no tiene número: documentoCodigo llega como null (spec §2)', () => {
    expect(ObservacionInspeccionSchema.safeParse({ ...observacion, documentoCodigo: null }).success).toBe(true);
  });
  it('rechaza un motivo vacío y una fecha que no es ISO 8601', () => {
    esperarFallaEn(ObservacionInspeccionSchema, { ...observacion, motivo: '' }, 'motivo');
    esperarFallaEn(ObservacionInspeccionSchema, { ...observacion, fecha: '02/12/2026' }, 'fecha');
  });
  it('la inspección y el resumen del técnico la llevan como campo opcional y anulable (compatible hacia atrás)', () => {
    expect(InspeccionSchema.safeParse({ ...inspeccion, estado: 'OBSERVADO', observacion }).success).toBe(true);
    expect(InspeccionSchema.safeParse({ ...inspeccion, observacion: null }).success).toBe(true);
    expect(InspeccionSchema.safeParse(inspeccion).success).toBe(true);
    esperarFallaEn(InspeccionSchema, { ...inspeccion, observacion: { ...observacion, motivo: '' } }, 'observacion.motivo');
    const resumen = {
      id,
      servicioId: '22222222-2222-2222-2222-222222222222',
      codigoInspeccion: 'GAFER-2026-KAPPA-001',
      estado: 'OBSERVADO',
      versionSync: 3,
      fechaEjecucion: '2026-09-28',
      tecnicosParticipantes: [],
      puedeSolicitarCorreccion: false,
      observacion,
    };
    expect(ResumenServicioTecnicoSchema.safeParse(resumen).success).toBe(true);
  });
});

describe('Sin aplicación en esta visita (D2b)', () => {
  it('se acepta sin consumos; los teléfonos anteriores no la envían', () => {
    expect(CerrarInspeccionSchema.parse({ sinAplicacion: true, consumos: [] })).toMatchObject({ sinAplicacion: true });
    expect(CerrarInspeccionSchema.safeParse({ consumos: [] }).success).toBe(true);
  });

  it('no se puede declarar sin aplicación y a la vez enviar consumos', () => {
    const r = CerrarInspeccionSchema.safeParse({
      sinAplicacion: true,
      consumos: [{ insumoId: '11111111-1111-4111-8111-111111111111', dosisAplicada: '5 ml/L', lote: 'L-1', cantidadUtilizada: 1 }],
    });
    expect(r.success).toBe(false);
  });
});
