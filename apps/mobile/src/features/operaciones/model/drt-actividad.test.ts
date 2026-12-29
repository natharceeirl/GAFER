import { describe, expect, it } from 'vitest';
import type { ActaServicioDrtBorrador, ItemEstacionPlanilla } from '@gafer/contracts';
import {
  actualizarCantidadGramosEstacion,
  cambiarActividadEstaciones,
  conReposicionSegunActividad,
  construirPayloadEstacionSync,
  actualizarConsumoEstacion,
  crearEstacionDrt,
  erroresPorCampoEstacion,
  marcarNoInspeccionadas,
  validarEstacionesPlanilla,
} from './estaciones-drt';
import { calcularFaltantes } from './acta-faltantes';
import { propagarCeboVisita, type CeboVisita } from './drt-visita';
import { estacionesParaVincular } from './recorrido-estaciones';
import type { EstacionMapa, EstacionServidor } from './mapa-estaciones';

const PLANO = '11111111-1111-4111-8111-111111111111';
const META = { actualizadoEn: '2026-12-28T10:00:00.000Z', actualizadoPor: 'Ana' };
const CEBO = { tipoCebo: 'BLOQUE_10G', cantidadGramos: 10, lote: 'L-1', vencimiento: '2027-05-01' };

const existente = (numero: number, extra: Partial<EstacionMapa> = {}): EstacionMapa => ({
  ...crearEstacionDrt(numero, { ...CEBO, planoId: PLANO }),
  estacionId: `22222222-2222-4222-8222-00000000000${numero}`,
  posicionEnImagen: { x: 0.1, y: 0.1 },
  ...extra,
});
const nueva = (numero: number, extra: Partial<EstacionMapa> = {}): EstacionMapa => ({
  ...crearEstacionDrt(numero, { ...CEBO, planoId: PLANO, esInstalacion: true, estadoFisico: 'BUENAS_CONDICIONES' }),
  posicionEnImagen: { x: 0.2, y: 0.2 },
  ...extra,
});

describe('el lote solo se declara donde se aplicó', () => {
  it('una estación sin revisar viaja con su motivo y sin el cebo ni el lote de la visita', () => {
    const [est] = marcarNoInspeccionadas([existente(1)], 'No inspeccionada: visita de emergencia', META);
    expect(est.lote).toBe('L-1');
    const payload = construirPayloadEstacionSync(est as EstacionMapa);
    expect(payload).toMatchObject({ estadoEstacion: 'SIN_ACCESO', observaciones: 'No inspeccionada: visita de emergencia' });
    for (const campo of ['lote', 'vencimiento', 'tipoCebo', 'cantidadGramos'] as const) expect(payload[campo]).toBeUndefined();
  });

  it('una extraviada que se repuso conserva su lote', () => {
    const repuesta = { ...existente(1), estado: 'EXTRAVIADA' as const, cantidadReposicion: 10, observaciones: 'Se cambió' };
    expect(construirPayloadEstacionSync(repuesta)).toMatchObject({ lote: 'L-1', cantidadReposicion: 10 });
  });
});

describe('cambiar la actividad no borra lo registrado', () => {
  it('a Instalación: una estación existente conserva consumo, reposición y estado', () => {
    const conConsumo = { ...actualizarConsumoEstacion(existente(1), true, 50, META), estadoFisico: 'BUENAS_CONDICIONES' as const };
    const [r] = cambiarActividadEstaciones([conConsumo], 'INSTALACION', CEBO, META);
    expect(r).toEqual(conConsumo);
    expect(r.esInstalacion).toBe(false);
  });

  it('a Instalación: una estación del borrador sin registro pasa a «instalada hoy» con el cebo de la visita', () => {
    const [r] = cambiarActividadEstaciones([crearEstacionDrt(1)], 'INSTALACION', CEBO, META);
    expect(r).toMatchObject({ esInstalacion: true, ...CEBO });
  });

  it('a Instalación: una estación del borrador con registro no se toca', () => {
    const sinAcceso = { ...crearEstacionDrt(1), estado: 'SIN_ACCESO' as const, observaciones: 'Candado' };
    expect(cambiarActividadEstaciones([sinAcceso], 'INSTALACION', CEBO, META)[0]).toEqual(sinAcceso);
  });

  it('a Monitoreo: la creada hoy en el plano sigue siendo instalada hoy; la de la lista sin plano, no', () => {
    const enLista = crearEstacionDrt(2, { esInstalacion: true });
    const [a, b] = cambiarActividadEstaciones([nueva(1), enLista], 'MONITOREO', CEBO, META);
    expect(a.esInstalacion).toBe(true);
    expect(b.esInstalacion).toBe(false);
  });
});

describe('validación por estación', () => {
  it('en una ampliación, la existente se inspecciona y la nueva solo se instala', () => {
    const r = validarEstacionesPlanilla([existente(1), nueva(2)], true);
    expect(r.errores).toEqual(['Estación #1: Debe registrar el estado físico (Buenas / Malas condiciones).']);
  });

  it('una estación creada hoy durante un Monitoreo no pide consumo', () => {
    const rara = nueva(3, { estado: 'CON_CONSUMO', huboConsumo: false });
    expect(validarEstacionesPlanilla([rara], false).valido).toBe(true);
    expect(erroresPorCampoEstacion(rara, false)).toEqual({});
  });

  it.each(['SIN_ACCESO', 'EXTRAVIADA'] as const)('%s no pide estado físico ni cebo: nadie lo vio', (estado) => {
    const est = { ...crearEstacionDrt(4), estado, observaciones: 'Motivo' };
    expect(validarEstacionesPlanilla([est], false).errores).toEqual([]);
    expect(erroresPorCampoEstacion(est, false)).toEqual({});
  });

  it('una estación retirada no bloquea el cierre', () => {
    expect(validarEstacionesPlanilla([existente(1, { retirada: true })], false).valido).toBe(true);
  });
});

describe('Evaluación sin estaciones', () => {
  const acta = (actividad: ActaServicioDrtBorrador['actividad']) =>
    ({ actividad, primeraVisita: false, planillaEstaciones: [] }) as unknown as ActaServicioDrtBorrador;
  const planilla = (a: ActaServicioDrtBorrador) => calcularFaltantes(a).filter((f) => f.campo === 'planillaEstaciones');

  it('se puede cerrar; en las demás actividades hace falta al menos una', () => {
    expect(planilla(acta('EVALUACION'))).toEqual([]);
    for (const a of ['INSTALACION', 'MONITOREO', 'EMERGENCIA'] as const) expect(planilla(acta(a))).toHaveLength(1);
  });
});

describe('marcar las no inspeccionadas', () => {
  it('solo toca las pendientes, deja el motivo y no inventa el estado físico', () => {
    const revisada = existente(1, { estadoFisico: 'BUENAS_CONDICIONES' });
    const retirada = existente(2, { retirada: true });
    const pendiente = existente(3);
    const r = marcarNoInspeccionadas([revisada, retirada, nueva(4), pendiente], 'No inspeccionada: visita de emergencia', META);
    expect(r.slice(0, 3)).toEqual([revisada, retirada, nueva(4)]);
    expect(r[3]).toMatchObject({ estado: 'SIN_ACCESO', observaciones: 'No inspeccionada: visita de emergencia', ...META });
    expect(r[3].estadoFisico).toBeUndefined();
  });

  it('no pisa una nota ya escrita', () => {
    const [r] = marcarNoInspeccionadas([existente(1, { observaciones: 'Puerta cerrada' })], 'Motivo', META);
    expect(r.observaciones).toBe('Puerta cerrada');
  });
});

describe('reposición', () => {
  it('Evaluación no propone reposición; Monitoreo propone lo consumido', () => {
    const previa = existente(1);
    const conConsumo = actualizarConsumoEstacion(previa, true, 50, META);
    expect(conReposicionSegunActividad(previa, conConsumo, 'EVALUACION')).toMatchObject({ consumoGramos: 5, cantidadReposicion: 0, repuestoGramos: 0 });
    expect(conReposicionSegunActividad(previa, conConsumo, 'MONITOREO').cantidadReposicion).toBe(5);
  });

  it('corregir los gramos base conserva el cambio de cebo por mal estado', () => {
    const est: ItemEstacionPlanilla = { ...existente(1), estadoFisico: 'MALAS_CONDICIONES', cantidadReposicion: 10, repuestoGramos: 10 };
    expect(actualizarCantidadGramosEstacion(est, 20, META)).toMatchObject({ cantidadGramos: 20, cantidadReposicion: 10, repuestoGramos: 10 });
  });

  it('cambiar solo el lote de la visita conserva lo repuesto a mano', () => {
    const cebo: CeboVisita = { ...CEBO, tipoCebo: 'BLOQUE_10G', segundoLote: false, lote2: '' };
    const est = { ...actualizarConsumoEstacion(existente(1), true, 50, META), repuestoGramos: 10, cantidadReposicion: 10 };
    const [r] = propagarCeboVisita([est], cebo, { ...cebo, lote: 'L-2' }, []);
    expect(r).toMatchObject({ lote: 'L-2', cantidadReposicion: 10, repuestoGramos: 10 });
    const [g] = propagarCeboVisita([est], cebo, { ...cebo, cantidadGramos: 20 }, []);
    expect(g).toMatchObject({ consumoGramos: 10, cantidadReposicion: 10 });
  });
});

describe('estaciones del servidor sin lugar en el plano', () => {
  it('también se suman a la visita', () => {
    const sinLugar = { numero: 7, posicion: null } as unknown as EstacionServidor;
    expect(estacionesParaVincular([], [sinLugar], PLANO)).toEqual([sinLugar]);
  });
});
