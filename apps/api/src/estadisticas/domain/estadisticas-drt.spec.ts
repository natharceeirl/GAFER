import { EstadisticasDrtResponseSchema } from '@gafer/contracts';
import { calcularEstadisticasDrt, mesesDelPeriodo, RegistroDrt } from './estadisticas-drt';

const PLANO_ALMACEN = 'a1111111-1111-4111-8111-111111111111';
const PLANO_PATIO = 'a2222222-2222-4222-8222-222222222222';
const SEDE_A = 'b1111111-1111-4111-8111-111111111111';
const SEDE_B = 'b2222222-2222-4222-8222-222222222222';
const PLANOS = new Map([
  [PLANO_ALMACEN, 'Almacén'],
  [PLANO_PATIO, 'Patio'],
]);

let correlativo = 0;
function registro(parcial: Partial<RegistroDrt> & { acta?: unknown } = {}): RegistroDrt {
  correlativo += 1;
  return {
    inspeccionId: `c${String(correlativo).padStart(7, '0')}-1111-4111-8111-111111111111`,
    codigoInspeccion: `INS-${correlativo}`,
    fecha: '2026-11-10',
    proyectoId: SEDE_A,
    proyectoNombre: 'Sede A',
    clienteCodigoCorto: 'QA1',
    acta: {},
    ...parcial,
  };
}

function estacion(numero: number, estado: string, extra: Record<string, unknown> = {}) {
  return { numero, estado, ...extra };
}

describe('mesesDelPeriodo (GAF-106)', () => {
  it('lista cada mes del período, cruzando el cambio de año', () => {
    expect(mesesDelPeriodo('2026-11-15', '2027-02-01')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(mesesDelPeriodo('2026-11-01', '2026-11-30')).toEqual(['2026-11']);
  });
});

describe('calcularEstadisticasDrt (GAF-106)', () => {
  const periodo = { desde: '2026-10-01', hasta: '2026-11-30' };

  it('con dos visitas el mismo día, la última es la de hora posterior y no la de código mayor', () => {
    const acta = (estado: string) => ({ planillaEstaciones: [estacion(1, estado)] });
    const instalacion = registro({ codigoInspeccion: 'INSP-fa0e', hora: '10:07:00', servicioId: 's1', acta: acta('SIN_ACTIVIDAD') });
    const monitoreo = registro({ codigoInspeccion: 'INSP-c55d', hora: '10:19:00', servicioId: 's1', acta: acta('CON_CONSUMO') });
    const r = calcularEstadisticasDrt([instalacion, monitoreo], PLANOS, periodo);
    expect(r.situacionActual).toMatchObject({ inspecciones: 1, conConsumo: 1, sinMovimiento: 0 });
    expect(r.ultimasInspecciones.map((i) => i.codigoInspeccion)).toEqual(['INSP-fa0e', 'INSP-c55d']);
  });

  it('cuenta los puntos de control por estado y suma los gramos de la planilla de cada acta', () => {
    const acta = {
      trampasActivadas: 3,
      roedoresDetectados: ['R_RATTUS', 'MUS_MUSCULUS'],
      planillaEstaciones: [
        estacion(1, 'SIN_ACTIVIDAD', { cantidadGramos: 40, consumoGramos: 0, planoId: PLANO_ALMACEN }),
        estacion(2, 'CON_CONSUMO', { cantidadGramos: 40, consumoGramos: 10, cantidadReposicion: 10, repuestoGramos: 99, planoId: PLANO_ALMACEN }),
        estacion(3, 'CON_CONSUMO', { cantidadGramos: 40, consumoGramos: 20, repuestoGramos: 20, planoId: PLANO_PATIO }),
        estacion(4, 'SIN_ACCESO', { cantidadGramos: 40 }),
        estacion(5, 'EXTRAVIADA'),
        // Retirada en la visita: ya no es un punto de control.
        estacion(6, 'SIN_ACTIVIDAD', { cantidadGramos: 40, retirada: true }),
      ],
    };
    const r = calcularEstadisticasDrt([registro({ acta, fecha: '2026-11-10' })], PLANOS, periodo);

    expect(EstadisticasDrtResponseSchema.parse(r)).toEqual(r);
    const conteo = { puntosControl: 5, sinMovimiento: 1, conConsumo: 2, sinAcceso: 1, extraviadas: 1 };
    expect(r.situacionActual).toEqual({ inspecciones: 1, ...conteo, trampasActivadas: 3 });
    expect(r.ultimasInspecciones[0]).toMatchObject({
      ...conteo,
      trampasActivadas: 3,
      especiesDetectadas: ['R_RATTUS', 'MUS_MUSCULUS'],
      ceboColocadoGramos: 160,
      ceboConsumidoGramos: 30,
      ceboRepuestoGramos: 30,
    });
    expect(r.resumenMensual).toEqual([
      { mes: '2026-10', inspecciones: 0, puntosControl: 0, sinMovimiento: 0, conConsumo: 0, sinAcceso: 0, extraviadas: 0, trampasActivadas: 0, inspeccionesConRoedores: 0 },
      { mes: '2026-11', inspecciones: 1, ...conteo, trampasActivadas: 3, inspeccionesConRoedores: 1 },
    ]);
    expect(r.consumoMensualCebo).toEqual([
      { mes: '2026-10', ceboColocadoGramos: 0, ceboConsumidoGramos: 0, ceboRepuestoGramos: 0 },
      { mes: '2026-11', ceboColocadoGramos: 160, ceboConsumidoGramos: 30, ceboRepuestoGramos: 30 },
    ]);
    expect(r.porArea).toEqual([
      { area: 'Almacén', puntosControl: 2, sinMovimiento: 1, conConsumo: 1, sinAcceso: 0, extraviadas: 0, ceboConsumidoGramos: 10 },
      { area: 'Patio', puntosControl: 1, sinMovimiento: 0, conConsumo: 1, sinAcceso: 0, extraviadas: 0, ceboConsumidoGramos: 20 },
      { area: null, puntosControl: 2, sinMovimiento: 0, conConsumo: 0, sinAcceso: 1, extraviadas: 1, ceboConsumidoGramos: 0 },
    ]);
    expect(r.areasDisponibles).toEqual(['Almacén', 'Patio']);
  });

  it('la situación actual toma la última inspección de cada servicio: dos servicios DRT de la misma sede suman los dos', () => {
    const una = (n: number) => ({ planillaEstaciones: Array.from({ length: n }, (_, i) => estacion(i + 1, 'CON_CONSUMO')), trampasActivadas: 0 });
    const SERVICIO_1 = 'd1111111-1111-4111-8111-111111111111';
    const SERVICIO_2 = 'd2222222-2222-4222-8222-222222222222';
    const r = calcularEstadisticasDrt(
      [
        registro({ fecha: '2026-11-02', acta: una(1), servicioId: SERVICIO_1 }),
        registro({ fecha: '2026-11-05', acta: una(2), servicioId: SERVICIO_1 }),
        registro({ fecha: '2026-11-03', acta: una(3), servicioId: SERVICIO_2 }),
      ],
      PLANOS,
      periodo,
    );
    expect(r.situacionActual).toMatchObject({ inspecciones: 2, puntosControl: 5 });
  });

  it('la situación actual suma la última inspección de cada sede; las últimas 5 van de la más antigua a la más reciente', () => {
    const una = (n: number) => ({ planillaEstaciones: Array.from({ length: n }, (_, i) => estacion(i + 1, 'CON_CONSUMO')), trampasActivadas: 1 });
    const registros = [
      registro({ fecha: '2026-10-02', acta: una(1) }),
      registro({ fecha: '2026-10-20', acta: una(2) }),
      registro({ fecha: '2026-11-05', acta: una(3) }),
      registro({ fecha: '2026-11-25', acta: una(4) }),
      registro({ fecha: '2026-11-03', acta: una(5), proyectoId: SEDE_B, proyectoNombre: 'Sede B' }),
      registro({ fecha: '2026-10-15', acta: una(6), proyectoId: SEDE_B, proyectoNombre: 'Sede B' }),
    ];
    const r = calcularEstadisticasDrt(registros, PLANOS, periodo);

    // Sede A: la del 25/11 (4 estaciones); sede B: la del 03/11 (5 estaciones).
    expect(r.situacionActual).toMatchObject({ inspecciones: 2, puntosControl: 9, conConsumo: 9, trampasActivadas: 2 });
    expect(r.ultimasInspecciones.map((i) => i.fecha)).toEqual(['2026-10-15', '2026-10-20', '2026-11-03', '2026-11-05', '2026-11-25']);
    expect(r.resumenMensual.map((m) => [m.mes, m.inspecciones, m.puntosControl])).toEqual([
      ['2026-10', 3, 9],
      ['2026-11', 3, 12],
    ]);
  });

  it('con filtro de área cuenta solo esas estaciones, descarta las inspecciones sin ellas y anula las métricas del acta', () => {
    const conAlmacen = registro({
      fecha: '2026-11-10',
      acta: {
        trampasActivadas: 2,
        roedoresDetectados: ['R_RATTUS'],
        planillaEstaciones: [estacion(1, 'CON_CONSUMO', { planoId: PLANO_ALMACEN, consumoGramos: 5 }), estacion(2, 'SIN_ACTIVIDAD', { planoId: PLANO_PATIO })],
      },
    });
    const soloPatio = registro({ fecha: '2026-11-20', acta: { planillaEstaciones: [estacion(1, 'SIN_ACTIVIDAD', { planoId: PLANO_PATIO })] } });

    const r = calcularEstadisticasDrt([conAlmacen, soloPatio], PLANOS, { ...periodo, area: ' almacén ' });

    expect(r.situacionActual).toEqual({ inspecciones: 1, puntosControl: 1, sinMovimiento: 0, conConsumo: 1, sinAcceso: 0, extraviadas: 0, trampasActivadas: null });
    expect(r.ultimasInspecciones).toHaveLength(1);
    expect(r.ultimasInspecciones[0]).toMatchObject({ inspeccionId: conAlmacen.inspeccionId, trampasActivadas: null, ceboConsumidoGramos: 5 });
    expect(r.resumenMensual[1]).toMatchObject({ inspecciones: 1, trampasActivadas: null, inspeccionesConRoedores: null });
    expect(r.porArea.map((a) => a.area)).toEqual(['Almacén']);
    // Las áreas para elegir no dependen del filtro.
    expect(r.areasDisponibles).toEqual(['Almacén', 'Patio']);
  });

  it('tolera actas incompletas o con datos inválidos sin inventar valores', () => {
    const r = calcularEstadisticasDrt(
      [
        registro({ acta: null }),
        registro({
          acta: {
            trampasActivadas: 'tres',
            roedoresDetectados: ['DESCONOCIDA', 'MUS_MUSCULUS'],
            planillaEstaciones: [estacion(1, 'OTRO'), { numero: 2 }, 'basura', estacion(3, 'CON_CONSUMO', { consumoGramos: -4, cantidadGramos: 'x' })],
          },
        }),
      ],
      PLANOS,
      periodo,
    );
    expect(EstadisticasDrtResponseSchema.safeParse(r).success).toBe(true);
    expect(r.situacionActual).toMatchObject({ puntosControl: 3, conConsumo: 1, sinMovimiento: 0, trampasActivadas: 0 });
    expect(r.ultimasInspecciones.at(-1)).toMatchObject({ especiesDetectadas: ['MUS_MUSCULUS'], ceboConsumidoGramos: 0, ceboColocadoGramos: 0 });
  });

  it('sin inspecciones entrega ceros y los meses vacíos del período', () => {
    const r = calcularEstadisticasDrt([], PLANOS, { desde: '2026-11-01', hasta: '2026-12-15' });
    expect(r.situacionActual).toEqual({ inspecciones: 0, puntosControl: 0, sinMovimiento: 0, conConsumo: 0, sinAcceso: 0, extraviadas: 0, trampasActivadas: 0 });
    expect(r.ultimasInspecciones).toEqual([]);
    expect(r.resumenMensual.map((m) => m.mes)).toEqual(['2026-11', '2026-12']);
    expect(r.porArea).toEqual([]);
    expect(r.areasDisponibles).toEqual([]);
  });

  it('una estación con un plano desconocido va a "Sin área"', () => {
    const r = calcularEstadisticasDrt(
      [registro({ acta: { planillaEstaciones: [estacion(1, 'SIN_ACTIVIDAD', { planoId: 'f9999999-9999-4999-8999-999999999999' })] } })],
      PLANOS,
      periodo,
    );
    expect(r.porArea).toEqual([{ area: null, puntosControl: 1, sinMovimiento: 1, conConsumo: 0, sinAcceso: 0, extraviadas: 0, ceboConsumidoGramos: 0 }]);
  });
});
