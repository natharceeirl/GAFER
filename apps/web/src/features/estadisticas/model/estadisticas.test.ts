import { describe, expect, it } from 'vitest';
import type { ActividadTecnico, Alerta } from '@gafer/contracts';
import {
  agruparAlertas,
  diasEntre,
  enlaceDeAlerta,
  mesesHasta,
  periodosMensuales,
  serviciosPorTecnico,
  totalesDeActividad,
  vencimientosPorPlazo,
} from './estadisticas';

const CLIENTE = '11111111-1111-4111-8111-111111111111';
const PROYECTO = '66666666-6666-4666-8666-666666666666';

const alerta = (parcial: Partial<Alerta>): Alerta => ({
  id: 'a',
  categoria: 'CLIENTE_SIN_SERVICIO',
  severidad: 'BAJA',
  entidad: { tipo: 'CLIENTE', clienteId: CLIENTE, codigoCorto: 'KAPPA', servicioId: null },
  mensaje: 'KAPPA: sin servicio hace 95 días',
  fecha: '2026-08-30',
  ...parcial,
});

const tecnico = (parcial: Partial<ActividadTecnico>): ActividadTecnico => ({
  tecnicoId: '55555555-5555-4555-8555-555555555555',
  tecnicoNombre: 'Juan Perez Gomez',
  visitasProgramadas: 4,
  visitasEjecutadas: 3,
  cumplimiento: 75,
  inspeccionesCerradas: 3,
  inspeccionesAbiertas: 0,
  ...parcial,
});

describe('fechas del panel', () => {
  it('diasEntre cuenta días calendario', () => {
    expect(diasEntre('2026-11-30', '2026-12-03')).toBe(3);
    expect(diasEntre('2026-12-03', '2026-11-30')).toBe(-3);
  });

  it('mesesHasta devuelve los últimos N meses terminando en el mes de hoy', () => {
    expect(mesesHasta('2026-09-23', 3)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(mesesHasta('2026-02-10', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
  });

  it('periodosMensuales cubre cada mes completo, y el actual solo hasta hoy', () => {
    expect(periodosMensuales('2026-03-10', 3)).toEqual([
      { mes: '2026-01', desde: '2026-01-01', hasta: '2026-01-31' },
      { mes: '2026-02', desde: '2026-02-01', hasta: '2026-02-28' },
      { mes: '2026-03', desde: '2026-03-01', hasta: '2026-03-10' },
    ]);
  });
});

describe('agruparAlertas (GAF-69)', () => {
  it('resume en categorías fijas, en orden de gravedad, aunque alguna esté vacía', () => {
    const grupos = agruparAlertas([
      alerta({ id: 'c1' }),
      alerta({ id: 'e1', categoria: 'ESTACION_AURA_ROJA', severidad: 'ALTA' }),
      alerta({ id: 'v1', categoria: 'CERTIFICADO_POR_VENCER', severidad: 'MEDIA' }),
      alerta({ id: 's1', categoria: 'STOCK_BAJO', severidad: 'MEDIA' }),
    ]);
    expect(grupos.map((g) => [g.categoria, g.titulo, g.tono, g.alertas.map((a) => a.id)])).toEqual([
      ['ESTACION_AURA_ROJA', 'Estaciones en aura roja', 'rojo', ['e1']],
      ['CERTIFICADO_POR_VENCER', 'Certificados vencidos o por vencer', 'amarillo', ['v1']],
      ['STOCK_BAJO', 'Insumos con stock bajo', 'amarillo', ['s1']],
      ['EQUIPO_MANTENIMIENTO', 'Equipos con mantenimiento programado', 'amarillo', []],
      ['DOCUMENTO_PENDIENTE', 'Documentos en revisión +48 h', 'amarillo', []],
      ['CORRECCION_SOLICITADA', 'Correcciones pedidas por técnicos', 'amarillo', []],
      ['CONSUMO_SIN_CONVERSION', 'Consumos sin descontar', 'ink', []],
      ['CLIENTE_SIN_SERVICIO', 'Clientes sin servicio 90+ días', 'ink', ['c1']],
    ]);
  });

  it('el stock bajo se marca en rojo cuando algún insumo ya no tiene stock', () => {
    const grupos = agruparAlertas([alerta({ categoria: 'STOCK_BAJO', severidad: 'ALTA' })]);
    expect(grupos.find((g) => g.categoria === 'STOCK_BAJO')?.tono).toBe('rojo');
  });

  it('los certificados se marcan en rojo cuando alguno ya venció', () => {
    const grupos = agruparAlertas([alerta({ categoria: 'CERTIFICADO_POR_VENCER', severidad: 'ALTA' })]);
    expect(grupos.find((g) => g.categoria === 'CERTIFICADO_POR_VENCER')?.tono).toBe('rojo');
  });
});

describe('enlaceDeAlerta (GAF-69)', () => {
  it('un vencimiento con certificado emitido lleva al certificado; sin él, a la ficha del cliente', () => {
    const certificadoId = '77777777-7777-4777-8777-777777777777';
    const servicioId = '22222222-2222-4222-8222-222222222222';
    const vencimiento = (extra: { certificadoId?: string | null }) =>
      alerta({ categoria: 'CERTIFICADO_POR_VENCER', entidad: { tipo: 'CLIENTE', clienteId: CLIENTE, codigoCorto: 'KAPPA', servicioId, ...extra } });
    expect(enlaceDeAlerta(vencimiento({ certificadoId }))).toEqual({ tipo: 'certificado', documentoId: certificadoId });
    expect(enlaceDeAlerta(vencimiento({ certificadoId: null }))).toEqual({ tipo: 'cliente', clienteId: CLIENTE });
    expect(enlaceDeAlerta(vencimiento({}))).toEqual({ tipo: 'cliente', clienteId: CLIENTE });
  });

  it('lleva al documento, al mapa de la sede o a la ficha del cliente', () => {
    const documentoId = '33333333-3333-4333-8333-333333333333';
    expect(
      enlaceDeAlerta(alerta({ entidad: { tipo: 'DOCUMENTO', documentoId, codigo: 'INF-1', clienteId: CLIENTE, codigoCorto: 'KAPPA' } })),
    ).toEqual({ tipo: 'documento', documentoId });
    expect(
      enlaceDeAlerta(
        alerta({
          entidad: {
            tipo: 'ESTACION',
            estacionId: '55555555-5555-4555-8555-555555555555',
            numero: 3,
            planoId: '44444444-4444-4444-8444-444444444444',
            planoNombre: 'Patio',
            proyectoId: PROYECTO,
            proyectoNombre: 'PLANTA_NORTE',
            clienteId: CLIENTE,
            codigoCorto: 'KAPPA',
          },
        }),
      ),
    ).toEqual({ tipo: 'mapa', clienteId: CLIENTE, proyectoId: PROYECTO });
    expect(enlaceDeAlerta(alerta({}))).toEqual({ tipo: 'cliente', clienteId: CLIENTE });
    expect(
      enlaceDeAlerta(
        alerta({ categoria: 'STOCK_BAJO', entidad: { tipo: 'INSUMO', insumoId: PROYECTO, nombreComercial: 'Producto Demo', inspeccionId: null } }),
      ),
    ).toEqual({ tipo: 'inventario' });
    expect(
      enlaceDeAlerta(
        alerta({ categoria: 'EQUIPO_MANTENIMIENTO', entidad: { tipo: 'EQUIPO', equipoId: PROYECTO, codigoInterno: 'EQ-1', nombre: 'Aspersora' } }),
      ),
    ).toEqual({ tipo: 'equipos' });
  });

  it('spec §7.5: un mantenimiento de equipo vencido marca la tarjeta en rojo', () => {
    const grupos = agruparAlertas([alerta({ categoria: 'EQUIPO_MANTENIMIENTO', severidad: 'ALTA' })]);
    expect(grupos.find((g) => g.categoria === 'EQUIPO_MANTENIMIENTO')?.tono).toBe('rojo');
  });
});

describe('actividad de técnicos (GAF-69)', () => {
  it('totalesDeActividad suma todas las filas, incluida la de visitas sin titular', () => {
    const filas = [tecnico({}), tecnico({ tecnicoId: null, tecnicoNombre: null, visitasProgramadas: 2, visitasEjecutadas: 0 })];
    expect(totalesDeActividad(filas)).toEqual({ programados: 6, ejecutados: 3 });
  });

  it('serviciosPorTecnico cuenta las visitas ejecutadas como titular, de mayor a menor y sin filas vacías', () => {
    const filas = [
      tecnico({ tecnicoNombre: 'Ana Torres Ruiz', visitasEjecutadas: 5 }),
      tecnico({}),
      tecnico({ tecnicoNombre: 'Luis Rojas Paz', visitasEjecutadas: 0 }),
      tecnico({ tecnicoId: null, tecnicoNombre: null, visitasEjecutadas: 2 }),
    ];
    expect(serviciosPorTecnico(filas)).toEqual([
      { etiqueta: 'Ana Torres Ruiz', valor: 5 },
      { etiqueta: 'Juan Perez Gomez', valor: 3 },
    ]);
  });
});

describe('vencimientosPorPlazo (GAF-69)', () => {
  it('agrupa el próximo vencimiento de cada cliente en vencidos, 30, 60 y 90 días', () => {
    const fila = (codigoCorto: string, proximoVencimiento: string | null) => ({ clienteId: codigoCorto, codigoCorto, proximoVencimiento });
    const plazos = vencimientosPorPlazo(
      [fila('A', '2026-12-01'), fila('B', '2026-12-03'), fila('C', '2027-01-02'), fila('D', '2027-01-03'), fila('E', '2027-03-03'), fila('F', '2027-03-04'), fila('G', null)],
      '2026-12-03',
    );
    expect(plazos.vencidos.map((v) => [v.cliente, v.dias])).toEqual([['A', -2]]);
    expect(plazos.en30.map((v) => v.cliente)).toEqual(['B', 'C']);
    expect(plazos.en60.map((v) => v.cliente)).toEqual(['D']);
    expect(plazos.en90.map((v) => v.cliente)).toEqual(['E']);
  });
});
