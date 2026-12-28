import type { InspeccionRegistrada } from '@gafer/contracts';
import {
  actividadPorZona,
  consumoPorEstacion,
  estadoActualDeEstaciones,
  evolucionDelPrograma,
  historialDeConsumo,
  insumosDeLaVisita,
  tendenciaAura,
} from './estadisticas-reporte-roedores';
import { estadoDelMapa, type EventoEstacion, type VisitaMapa } from './mapa';
import { reporteRoedores } from './reporte-roedores';

function insp(consumo: boolean, extra: Partial<InspeccionRegistrada> = {}): InspeccionRegistrada {
  return {
    fecha: '',
    tipoCebo: 'Bloque',
    cantidadGramos: 20,
    lote: 'L-1',
    vencimiento: '2027-01-01',
    huboConsumo: consumo,
    ...(consumo ? { porcentajeConsumo: 50, cantidadReposicion: 10 } : { estadoFisico: 'BUENAS_CONDICIONES' as const, cantidadRepuesta: 0 }),
    ...extra,
  };
}

const ev = (estacionId: string, numero: number, inspeccion: InspeccionRegistrada | null, extra: Partial<EventoEstacion> = {}): EventoEstacion => ({
  estacionId,
  numero,
  planoId: 'pb',
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 32 * numero, y: 32 },
  instalada: inspeccion === null,
  reubicadaDesde: null,
  inspeccion,
  ...extra,
});
const visita = (n: number, eventos: EventoEstacion[]): VisitaMapa => ({ id: `v${n}`, fecha: `2026-01-${String(n).padStart(2, '0')}`, tecnico: 'T', eventos });

/** E1 consume en las visitas 2, 3 y 5; E2 nunca; E3 se instala en la visita 4. */
const PLANTA: VisitaMapa[] = [
  visita(1, [ev('e1', 1, null), ev('e2', 2, null)]),
  visita(2, [ev('e1', 1, insp(true)), ev('e2', 2, insp(false))]),
  visita(3, [ev('e1', 1, insp(true, { porcentajeConsumo: 100 })), ev('e2', 2, insp(false))]),
  visita(4, [ev('e1', 1, insp(false)), ev('e2', 2, insp(false, { estadoEstacion: 'SIN_ACCESO' })), ev('e3', 3, null)]),
  visita(5, [ev('e1', 1, insp(true, { porcentajeConsumo: 25, lote: 'L-2' })), ev('e2', 2, insp(false)), ev('e3', 3, insp(true, { cantidadReposicion: 5 }))]),
];

describe('tendenciaAura (§6.2): cómo cambió el aura respecto de la visita anterior', () => {
  it('sube, baja o queda igual según el nivel del aura', () => {
    expect(tendenciaAura('VERDE', 'AMARILLO')).toBe('SUBE');
    expect(tendenciaAura('ROJO', 'NARANJA')).toBe('BAJA');
    expect(tendenciaAura('ROJO', 'ROJO')).toBe('IGUAL');
    expect(tendenciaAura('SIN_COLOR', 'SIN_COLOR')).toBe('IGUAL');
  });

  it('una estación sin visita anterior parte de "sin aura"', () => {
    expect(tendenciaAura(undefined, 'VERDE')).toBe('SUBE');
    expect(tendenciaAura(undefined, 'SIN_COLOR')).toBe('IGUAL');
  });
});

describe('historialDeConsumo (§10.2 tabla de calor)', () => {
  it('pone las estaciones presentes en filas y las últimas visitas del plano en columnas, con lo visto en cada una', () => {
    const tabla = historialDeConsumo({ id: 'pb', nombre: 'Planta baja' }, PLANTA, 4, 4);
    expect(tabla.visitas.map((v) => v.fecha)).toEqual(['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05']);
    expect(tabla.filas.map((f) => f.numero)).toEqual([1, 2, 3]);
    expect(tabla.filas[0].celdas).toEqual([
      { estado: 'CON_CONSUMO', porcentaje: 50 },
      { estado: 'CON_CONSUMO', porcentaje: 100 },
      { estado: 'SIN_CONSUMO' },
      { estado: 'CON_CONSUMO', porcentaje: 25 },
    ]);
    expect(tabla.filas[1].celdas.map((c) => c?.estado)).toEqual(['SIN_CONSUMO', 'SIN_CONSUMO', 'SIN_INSPECCION', 'SIN_CONSUMO']);
    // E3 no existía en las visitas 2 y 3: celda vacía; se instaló en la 4.
    expect(tabla.filas[2].celdas).toEqual([null, null, { estado: 'INSTALADA' }, { estado: 'CON_CONSUMO', porcentaje: 50 }]);
  });

  it('por defecto muestra a lo sumo 6 visitas y nunca las posteriores a la del reporte', () => {
    expect(historialDeConsumo({ id: 'pb', nombre: 'Planta baja' }, PLANTA, 2).visitas.map((v) => v.visitaId)).toEqual(['v1', 'v2', 'v3']);
  });
});

describe('evolucionDelPrograma (§10.2 línea): estaciones con consumo por visita a lo largo del programa', () => {
  const ALMACEN: VisitaMapa[] = [
    { ...visita(2, [ev('a1', 1, null, { planoId: 'al' })]), id: 'v2' },
    { ...visita(5, [ev('a1', 1, insp(true), { planoId: 'al' })]), id: 'v5' },
  ];

  it('suma los planos de cada visita, en orden, hasta la del reporte, y cuenta la visita acumulada', () => {
    const { visitaAcumulada, evolucion } = evolucionDelPrograma([PLANTA, ALMACEN], 'v4');
    expect(visitaAcumulada).toBe(4);
    expect(evolucion).toEqual([
      { visitaId: 'v1', fecha: '2026-01-01', estaciones: 2, conConsumo: 0 },
      { visitaId: 'v2', fecha: '2026-01-02', estaciones: 3, conConsumo: 1 },
      { visitaId: 'v3', fecha: '2026-01-03', estaciones: 2, conConsumo: 1 },
      { visitaId: 'v4', fecha: '2026-01-04', estaciones: 3, conConsumo: 0 },
    ]);
    expect(evolucionDelPrograma([PLANTA, ALMACEN], 'v5').evolucion.at(-1)).toEqual({ visitaId: 'v5', fecha: '2026-01-05', estaciones: 4, conConsumo: 3 });
  });
});

describe('insumos de la visita (§6.2 sección 3)', () => {
  it('agrupa el cebo por tipo, lote y vencimiento y suma lo repuesto en las estaciones inspeccionadas en la visita', () => {
    const estaciones = estadoDelMapa(PLANTA, 4);
    expect(insumosDeLaVisita([estaciones], '2026-01-05')).toEqual([
      { rodenticida: 'Bloque', lote: 'L-1', vencimiento: '2027-01-01', estaciones: 2, cantidadRepuestaGramos: 5 },
      { rodenticida: 'Bloque', lote: 'L-2', vencimiento: '2027-01-01', estaciones: 1, cantidadRepuestaGramos: 10 },
    ]);
  });

  it('una visita sin inspecciones (solo instalación) no tiene insumos repuestos que listar', () => {
    expect(insumosDeLaVisita([estadoDelMapa(PLANTA, 0)], '2026-01-01')).toEqual([]);
  });
});

describe('actividad por zona y estado actual (§10.2 torta y barras)', () => {
  const datos = reporteRoedores({
    proyectoId: 'p',
    visita: { id: 'v5', fecha: '2026-01-05' },
    planos: [
      { plano: { id: 'pb', nombre: 'Planta baja', puntos: [], cerrado: false }, historial: PLANTA },
      {
        plano: { id: 'al', nombre: 'Almacén', puntos: [], cerrado: false },
        historial: [visita(4, [ev('a1', 1, null, { planoId: 'al' })]), visita(5, [ev('a1', 1, insp(true), { planoId: 'al' })])],
      },
    ],
  })!;

  it('la zona es el plano (como "Estaciones por área" del panel): estaciones y estaciones con consumo en la visita', () => {
    expect(actividadPorZona(datos.planos)).toEqual([
      { zona: 'Planta baja', estaciones: 3, conConsumo: 2 },
      { zona: 'Almacén', estaciones: 1, conConsumo: 1 },
    ]);
  });

  it('en un solo plano conserva las seis estaciones de mayor consumo y suma el resto', () => {
    const porcentajes: InspeccionRegistrada['porcentajeConsumo'][] = [25, 100, 50, undefined, 75, 25, 100, 50];
    const [plano] = datos.planos;
    const base = plano.estaciones[0];
    const estaciones = porcentajes.map((porcentaje, i) => ({
      ...base,
      estacion: { ...base.estacion, numero: i + 1 },
      historial: [insp(true, { porcentajeConsumo: 100 }), insp(true, { porcentajeConsumo: porcentaje })],
    }));
    expect(consumoPorEstacion([{ ...plano, estaciones }])).toEqual([
      { numero: 2, estaciones: 1, peso: 100, porcentajeConsumo: 100 },
      { numero: 7, estaciones: 1, peso: 100, porcentajeConsumo: 100 },
      { numero: 5, estaciones: 1, peso: 75, porcentajeConsumo: 75 },
      { numero: 3, estaciones: 1, peso: 50, porcentajeConsumo: 50 },
      { numero: 8, estaciones: 1, peso: 50, porcentajeConsumo: 50 },
      { numero: 1, estaciones: 1, peso: 25, porcentajeConsumo: 25 },
      { numero: null, estaciones: 2, peso: 26, porcentajeConsumo: null },
    ]);
    // «Por zona» sigue contando estaciones: nunca lleva porcentajes.
    expect(actividadPorZona([{ ...plano, estaciones }])).toEqual([{ zona: 'Planta baja', estaciones: 8, conConsumo: 8 }]);
  });

  it('una estación con actividad sin porcentaje registrado conserva una porción mínima y lo deja en null', () => {
    const [plano] = datos.planos;
    const base = plano.estaciones.find((e) => e.estacion.colorIcono === 'ROJO')!;
    const estaciones = [{ ...base, historial: [insp(true, { porcentajeConsumo: undefined })] }];
    expect(consumoPorEstacion([{ ...plano, estaciones }])).toEqual([
      { numero: base.estacion.numero, estaciones: 1, peso: 1, porcentajeConsumo: null },
    ]);
  });

  it('con varios planos no hay detalle por estación', () => {
    expect(consumoPorEstacion(datos.planos)).toBeUndefined();
  });

  it('en un solo plano sin consumo no genera porciones', () => {
    const [plano] = datos.planos;
    const estaciones = plano.estaciones.filter((e) => e.estacion.colorIcono !== 'ROJO');
    expect(consumoPorEstacion([{ ...plano, estaciones }])).toEqual([]);
  });

  it('cuenta todas las estaciones por estado en la visita, por color del ícono y por color del aura', () => {
    expect(estadoActualDeEstaciones(datos.planos)).toEqual({
      porEstado: { SIN_ACTIVIDAD: 1, CON_ACTIVIDAD: 3, SIN_INSPECCION: 0, CAMBIO_CEBO: 0 },
      icono: { VERDE: 1, ROJO: 3 },
      aura: { SIN_COLOR: 1, VERDE: 2, AMARILLO: 1, NARANJA: 0, ROJO: 0 },
    });
  });
});

describe('reporteRoedores con las estadísticas para el cliente (§6.2 / §10.2)', () => {
  const datos = reporteRoedores({
    proyectoId: 'p',
    visita: { id: 'v5', fecha: '2026-01-05' },
    planos: [{ plano: { id: 'pb', nombre: 'Planta baja', puntos: [], cerrado: false }, historial: PLANTA }],
  })!;

  it('congela la tendencia de cada estación respecto de la visita anterior del plano', () => {
    // E1: VERDE (v4 sin consumo) → AMARILLO; E2: SIN_COLOR → SIN_COLOR; E3: instalada en v4 → VERDE.
    expect(datos.planos[0].estaciones.map((e) => [e.estacion.numero, e.estacion.colorAura, e.tendencia])).toEqual([
      [1, 'AMARILLO', 'SUBE'],
      [2, 'SIN_COLOR', 'IGUAL'],
      [3, 'VERDE', 'SUBE'],
    ]);
  });

  it('congela el plano de la visita anterior para el mapa comparativo; la primera visita no tiene anterior', () => {
    const anterior = datos.planos[0].anterior!;
    expect(anterior).toMatchObject({ visitaId: 'v4', fecha: '2026-01-04', imagen: null });
    expect(anterior.estaciones.map((e) => [e.estacion.numero, e.estacion.colorAura])).toEqual([
      [1, 'VERDE'],
      [2, 'SIN_COLOR'],
      [3, 'SIN_COLOR'],
    ]);
    const primera = reporteRoedores({
      proyectoId: 'p',
      visita: { id: 'v1', fecha: '2026-01-01' },
      planos: [{ plano: { id: 'pb', nombre: 'Planta baja', puntos: [], cerrado: false }, historial: PLANTA }],
    })!;
    expect(primera.planos[0].anterior).toBeNull();
  });

  it('calcula las estadísticas con lo registrado en campo, sin el cumplimiento (lo agrega quien conoce el contrato)', () => {
    expect(datos.estadisticas).toMatchObject({
      visitaAcumulada: 5,
      porZona: [{ zona: 'Planta baja', estaciones: 3, conConsumo: 2 }],
      consumoPorEstacion: [
        { numero: 3, estaciones: 1, peso: 50, porcentajeConsumo: 50 },
        { numero: 1, estaciones: 1, peso: 25, porcentajeConsumo: 25 },
      ],
      cumplimiento: null,
    });
    expect(datos.estadisticas?.evolucion.map((v) => v.conConsumo)).toEqual([0, 1, 1, 0, 2]);
    expect(datos.estadisticas?.historialConsumo[0].visitas).toHaveLength(5);
    expect(datos.estadisticas?.insumos.map((i) => i.lote)).toEqual(['L-1', 'L-2']);
  });
});
