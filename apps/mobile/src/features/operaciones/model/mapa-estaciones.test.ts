import { describe, it, expect } from 'vitest';
import type { ImagenDelPlano, ItemEstacionPlanilla, MapaVisita } from '@gafer/contracts';
import { OperacionSyncSchema, PayloadEstacionSyncSchema } from '@gafer/contracts';
import { cambiarTipoDispositivoEstacion, crearEstacionDrt, esTrampa, construirPayloadEstacionSync, restaurarCamposMapa, conCamposMapa } from './estaciones-drt';
import {
  construirEstacionesServidor,
  construirMarcadores,
  estacionDesdeServidor,
  estacionIdPorNumero,
  estacionesServidorFaltantes,
  resolverColorIcono,
  resolverEstadoVisita,
  resolverTipoDispositivo,
  numeroAlUbicar,
  siguienteNumeroLibre,
  ubicarEstacion,
  UMBRAL_REUBICACION,
  type EstacionMapa,
} from './mapa-estaciones';

const PLANO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTRO_PLANO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const E1 = 'e1111111-1111-4111-8111-111111111111';
const E2 = 'e2222222-2222-4222-8222-222222222222';
const VISITA = 'f1111111-1111-4111-8111-111111111111';

const imagen: ImagenDelPlano = {
  version: 2,
  url: 'https://s3/img',
  contentType: 'image/jpeg',
  vigenteDesde: '2026-11-01',
  ubicaciones: [
    { estacionId: E1, posicion: { x: 0.2, y: 0.3 } },
    { estacionId: E2, posicion: { x: 0.8, y: 0.6 } },
  ],
};

function mapaVisita(): MapaVisita {
  const hist = { fecha: '2026-11-01', huboConsumo: false, porcentajeConsumo: 0, consumoGramos: 0 };
  const base = { posicion: { x: 0, y: 0 }, reubicadaDesde: null, instaladaEnVisita: false, reubicaciones: [], historial: [], consumosSeguidos: 0 };
  void hist;
  return {
    planoId: PLANO,
    visitaId: VISITA,
    fecha: '2026-11-01',
    estaciones: [
      { ...base, estacion: { id: E2, numero: 2, tipoEstacion: 'TRAMPA_MECANICA', colorIcono: 'VERDE', colorAura: 'NARANJA' } },
      { ...base, estacion: { id: E1, numero: 1, tipoEstacion: 'CEBO_RATICIDA', colorIcono: 'ROJO', colorAura: 'ROJO' } },
    ],
    resumen: { estaciones: 2, circulos: 1, cuadrados: 1, icono: {}, aura: {}, desde: '2026-11-01', hasta: '2026-11-01' },
    irradiacion: [],
    imagen: null,
  } as MapaVisita;
}

const servidor = construirEstacionesServidor(mapaVisita(), imagen);

function est(numero: number, extra: Partial<EstacionMapa> = {}): EstacionMapa {
  return {
    ...crearEstacionDrt(numero, {
      tipoCebo: 'BLOQUE_10G',
      cantidadGramos: 20,
      lote: 'L-1',
      vencimiento: '2027-01-01',
      estadoFisico: 'BUENAS_CONDICIONES',
    }),
    ...extra,
  };
}

describe('estaciones del servidor por número', () => {
  it('une la última visita con las ubicaciones de la imagen y mapea número a estacionId', () => {
    expect(servidor.map((s) => [s.numero, s.estacionId, s.posicion])).toEqual([
      [1, E1, { x: 0.2, y: 0.3 }],
      [2, E2, { x: 0.8, y: 0.6 }],
    ]);
    expect(estacionIdPorNumero(2, servidor)).toBe(E2);
    expect(estacionIdPorNumero(9, servidor)).toBeUndefined();
  });

  it('plano sin foto: la posición sale de la cuadrícula (posición * 1000) en el espacio 0..1', () => {
    const m = mapaVisita();
    m.estaciones[1].posicion = { x: 250, y: 600 };
    m.estaciones[0].posicion = { x: 5000, y: -3 };
    const sinFoto = construirEstacionesServidor(m, null);
    expect(sinFoto.map((s) => s.posicion)).toEqual([{ x: 0.25, y: 0.6 }, { x: 1, y: 0 }]);
  });

  it('estacionDesdeServidor: una trampa del plano llega como trampa y sin cebo; el cebo solo en las de cebo', () => {
    const cebo = { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L-9' };
    const trampa = estacionDesdeServidor(
      { ...servidor[0], numero: 3, estacionId: E2, tipoEstacion: 'TRAMPA_MECANICA', tipoDispositivo: 'TRAMPA_GOMA' },
      PLANO,
      { esInstalacion: false, cebo },
    );
    expect(trampa).toMatchObject({ numero: 3, estacionId: E2, planoId: PLANO, tipoEstacion: 'TRAMPA_MECANICA', tipoDispositivo: 'TRAMPA_GOMA' });
    expect(trampa.lote).toBe('');
    expect(esTrampa(trampa)).toBe(true);
    const deCebo = estacionDesdeServidor(servidor[0], PLANO, { esInstalacion: false, cebo });
    expect(deCebo).toMatchObject({ tipoEstacion: 'CEBO_RATICIDA', tipoDispositivo: 'CEBO_RATICIDA', lote: 'L-9', cantidadGramos: 20 });
    // Trampa sin especificar: no es un tipo elegible, se conserva solo la forma.
    const sinEspecificar = estacionDesdeServidor(
      { ...servidor[0], tipoEstacion: 'TRAMPA_MECANICA', tipoDispositivo: 'TRAMPA_SIN_ESPECIFICAR' },
      PLANO,
      { esInstalacion: false },
    );
    expect(sinEspecificar.tipoDispositivo).toBeUndefined();
  });

  it('sin visitas no hay estaciones del servidor', () => {
    expect(construirEstacionesServidor(null, imagen)).toEqual([]);
  });
});

describe('color del ícono: lo registrado hoy manda sobre el servidor', () => {
  const s1 = servidor[0]; // servidor: ROJO
  const s2 = servidor[1]; // servidor: VERDE

  it('sin datos del borrador usa el color del servidor, y VERDE si tampoco hay', () => {
    expect(resolverColorIcono(undefined, s1)).toBe('ROJO');
    expect(resolverColorIcono(undefined, s2)).toBe('VERDE');
    expect(resolverColorIcono(undefined, undefined)).toBe('VERDE');
  });

  it('un consumo del borrador pasa a ROJO aunque el servidor tuviera VERDE', () => {
    const conConsumo = { ...est(2), estado: 'CON_CONSUMO' as const, huboConsumo: true, porcentajeConsumo: 50 as const };
    expect(resolverColorIcono(conConsumo, s2)).toBe('ROJO');
  });

  it('una inspección sin consumo en el borrador pasa a VERDE aunque el servidor tuviera ROJO', () => {
    expect(resolverColorIcono(est(1), s1)).toBe('VERDE');
  });

  it('una estación recién abierta (sin estado físico) conserva el color del servidor', () => {
    const sinInspeccionar: ItemEstacionPlanilla = crearEstacionDrt(1);
    expect(resolverColorIcono(sinInspeccionar, s1)).toBe('ROJO');
  });
});

describe('ubicar y reubicar', () => {
  it('ubicar una estación enlaza el estacionId del servidor por número y no la marca reubicada si no se movió', () => {
    const r = ubicarEstacion(est(1), PLANO, { x: 0.2, y: 0.3 }, servidor);
    expect(r).toMatchObject({ planoId: PLANO, estacionId: E1, posicionEnImagen: { x: 0.2, y: 0.3 } });
    expect(r.reubicada).toBeUndefined();
  });

  it('moverla respecto a su posición del servidor la marca reubicada; devolverla la desmarca', () => {
    const movida = ubicarEstacion(est(1), PLANO, { x: 0.5, y: 0.5 }, servidor);
    expect(movida.reubicada).toBe(true);
    const devuelta = ubicarEstacion(movida, PLANO, { x: 0.2, y: 0.3 }, servidor);
    expect(devuelta.reubicada).toBeUndefined();
  });

  it('una estación nueva (sin equivalente en el servidor) nunca es reubicada y no lleva estacionId', () => {
    const r = ubicarEstacion(est(7), PLANO, { x: 0.9, y: 0.1 }, servidor);
    expect(r.reubicada).toBeUndefined();
    expect(r.estacionId).toBeUndefined();
  });
});

describe('marcadores del plano', () => {
  it('dibuja las del servidor, toma las del borrador por número y deja sin ubicar las nuevas', () => {
    const borrador: EstacionMapa[] = [est(1, { planoId: PLANO }), est(3, { planoId: PLANO }), est(4, { planoId: PLANO, posicionEnImagen: { x: 0.9, y: 0.9 }, tipoEstacion: 'TRAMPA_MECANICA' })];
    const { marcadores, sinUbicar } = construirMarcadores(PLANO, borrador, servidor);
    expect(marcadores.map((m) => m.numero)).toEqual([1, 2, 4]);
    expect(sinUbicar).toEqual([3]);
    const m1 = marcadores.find((m) => m.numero === 1)!;
    expect(m1).toMatchObject({ enBorrador: true, colorIcono: 'VERDE', colorAura: 'ROJO', tipoEstacion: 'CEBO_RATICIDA' });
    const m2 = marcadores.find((m) => m.numero === 2)!;
    expect(m2).toMatchObject({ enBorrador: false, colorIcono: 'VERDE', colorAura: 'NARANJA', tipoEstacion: 'TRAMPA_MECANICA' });
    expect(marcadores.find((m) => m.numero === 4)).toMatchObject({ colorAura: 'SIN_COLOR', posicion: { x: 0.9, y: 0.9 } });
  });

  it('una estación sin plano o de otro plano con el mismo número no es la del servidor de este plano', () => {
    // La 2 sin plano y la 1 de otro plano no se enlazan con las del servidor: son otras estaciones.
    const borrador = [est(2), est(1, { planoId: OTRO_PLANO, posicionEnImagen: { x: 0.4, y: 0.4 } })];
    const { marcadores, sinUbicar } = construirMarcadores(PLANO, borrador, servidor);
    expect(marcadores.map((m) => [m.numero, m.enBorrador])).toEqual([
      [1, false],
      [2, false],
    ]);
    expect(sinUbicar).toEqual([2]); // la sin plano espera su lugar
  });

  it('las estaciones de otro plano no aparecen', () => {
    const borrador = [est(5, { planoId: OTRO_PLANO, posicionEnImagen: { x: 0.1, y: 0.1 } })];
    const { marcadores, sinUbicar } = construirMarcadores(PLANO, borrador, servidor);
    expect(marcadores.map((m) => m.numero)).toEqual([1, 2]);
    expect(sinUbicar).toEqual([]);
  });

  it('la posición del borrador manda sobre la del servidor (estación movida)', () => {
    const movida = ubicarEstacion(est(1), PLANO, { x: 0.6, y: 0.6 }, servidor);
    const { marcadores } = construirMarcadores(PLANO, [movida], servidor);
    expect(marcadores.find((m) => m.numero === 1)).toMatchObject({ posicion: { x: 0.6, y: 0.6 }, reubicada: true });
  });

  it('siguiente número libre (1..100) no choca con borrador ni servidor, y se agota en 100', () => {
    expect(siguienteNumeroLibre([est(3, { planoId: PLANO })], servidor, PLANO)).toBe(4);
    const lleno = Array.from({ length: 100 }, (_, i) => est(i + 1, { planoId: PLANO }));
    expect(siguienteNumeroLibre(lleno, [], PLANO)).toBeNull();
  });

  it('el número libre se cuenta dentro de cada plano (la numeración es por plano)', () => {
    const borrador = [est(1, { planoId: PLANO }), est(2, { planoId: PLANO }), est(3, { planoId: PLANO }), est(1, { planoId: OTRO_PLANO })];
    // Plano con 1, 2 y 3 en el borrador (y 1, 2 en el servidor): el 4.
    expect(siguienteNumeroLibre(borrador, servidor, PLANO)).toBe(4);
    // Otro plano con solo la 1 y nada en el servidor: el 2, aunque los números 2 y 3 existan en el primero.
    expect(siguienteNumeroLibre(borrador, [], OTRO_PLANO)).toBe(2);
    // Plano sin estaciones: el 1.
    expect(siguienteNumeroLibre(borrador, [], 'cccccccc-cccc-4ccc-8ccc-cccccccccccc')).toBe(1);
  });

  it('sin plano (sede sin mapa) se cuenta solo entre las estaciones sin plano', () => {
    const borrador = [est(1), est(2), est(1, { planoId: PLANO }), est(2, { planoId: PLANO }), est(3, { planoId: PLANO }), est(4, { planoId: PLANO })];
    expect(siguienteNumeroLibre(borrador, servidor)).toBe(3);
    expect(siguienteNumeroLibre([], [])).toBe(1);
  });

  it('al ubicar una estación sin plano, conserva su número si está libre y, si no, toma el siguiente libre del plano', () => {
    const borrador = [est(3, { planoId: PLANO })];
    expect(numeroAlUbicar(est(7), PLANO, borrador, servidor)).toBe(7);
    expect(numeroAlUbicar(est(3), PLANO, borrador, servidor)).toBe(4); // 3 en el borrador del plano
    expect(numeroAlUbicar(est(2), PLANO, [], servidor)).toBe(3); // 2 en el servidor del plano
    expect(numeroAlUbicar(est(2), OTRO_PLANO, borrador, [])).toBe(2); // libre en otro plano
    expect(numeroAlUbicar(est(3, { planoId: PLANO }), PLANO, borrador, servidor)).toBe(3); // ya es del plano
  });

  it('un hueco libre se reutiliza antes que el máximo + 1', () => {
    expect(siguienteNumeroLibre([est(1, { planoId: PLANO }), est(3, { planoId: PLANO })], [], PLANO)).toBe(2);
  });

  it('las del servidor que faltan en el borrador se pueden traer a la visita', () => {
    expect(estacionesServidorFaltantes(PLANO, [est(1, { planoId: PLANO })], servidor).map((s) => s.numero)).toEqual([2]);
    // La 1 de otro plano no cubre la 1 de este.
    expect(estacionesServidorFaltantes(PLANO, [est(1, { planoId: OTRO_PLANO })], servidor).map((s) => s.numero)).toEqual([1, 2]);
  });
});

describe('payload REGISTRO_ESTACION con el mapa', () => {
  it('envía planoId + posicionEnImagen (+ estacionId) y NO envía X/Y manual', () => {
    const ubicada = ubicarEstacion(est(1, { posicion: { x: 120, y: 80 } }), PLANO, { x: 0.5, y: 0.25 }, servidor);
    const payload = construirPayloadEstacionSync(ubicada);
    expect(payload).toMatchObject({ planoId: PLANO, estacionId: E1, posicionEnImagen: { x: 0.5, y: 0.25 }, numeroEstacion: 1 });
    expect(payload).not.toHaveProperty('posicion');
    expect(PayloadEstacionSyncSchema.safeParse(payload).success).toBe(true);
  });

  it('una estación nueva instalada desde el mapa envía tipoEstacion; una existente no lo necesita', () => {
    const nueva = { ...est(7, { esInstalacion: true, tipoEstacion: 'TRAMPA_MECANICA' }), planoId: PLANO, posicionEnImagen: { x: 0.1, y: 0.9 } };
    expect(construirPayloadEstacionSync(nueva, true)).toMatchObject({ tipoEstacion: 'TRAMPA_MECANICA', planoId: PLANO, esInstalacion: true });
    const existente = ubicarEstacion(est(2), PLANO, { x: 0.8, y: 0.6 }, servidor);
    expect(construirPayloadEstacionSync(existente)).not.toHaveProperty('tipoEstacion');
  });

  it('el consumo del borrador define colorIcono ROJO en el payload', () => {
    const conConsumo = { ...est(2), estado: 'CON_CONSUMO' as const, huboConsumo: true, porcentajeConsumo: 25 as const, consumoGramos: 5 };
    expect(construirPayloadEstacionSync(conConsumo)).toMatchObject({ huboConsumo: true, colorIcono: 'ROJO' });
  });

  it('conCamposMapa conserva la posición tras validar el acta (el envío al servidor la necesita)', () => {
    const original = ubicarEstacion(est(1), PLANO, { x: 0.25, y: 0.75 }, []);
    const { posicionEnImagen: _p, ...validada } = original;
    const acta = conCamposMapa({ planillaEstaciones: [validada] }, { planillaEstaciones: [original] });
    const [r] = restaurarCamposMapa(acta.planillaEstaciones, acta.planillaEstaciones);
    expect(construirPayloadEstacionSync(r)).toMatchObject({ planoId: PLANO, posicionEnImagen: { x: 0.25, y: 0.75 } });
    expect(conCamposMapa({ planillaEstaciones: [validada] }, {}).planillaEstaciones).toEqual([validada]);
  });

  it('restaurarCamposMapa empareja por (plano, número): el mismo número en dos planos no intercambia ids ni posiciones', () => {
    const enPlano = { ...ubicarEstacion(est(1), PLANO, { x: 0.1, y: 0.2 }, servidor) };
    const enOtro = { ...est(1), planoId: OTRO_PLANO, estacionId: E2, posicionEnImagen: { x: 0.9, y: 0.8 } };
    const sinMapa = (e: EstacionMapa) => {
      const { posicionEnImagen: _p, estacionId: _e, reubicada: _r, ...resto } = e;
      return resto;
    };
    const [r1, r2] = restaurarCamposMapa([sinMapa(enOtro), sinMapa(enPlano)], [enPlano, enOtro]);
    expect(r1).toMatchObject({ planoId: OTRO_PLANO, estacionId: E2, posicionEnImagen: { x: 0.9, y: 0.8 } });
    expect(r2).toMatchObject({ planoId: PLANO, estacionId: E1, posicionEnImagen: { x: 0.1, y: 0.2 } });
  });

  it('ubicarEstacion: un toque tembloroso (bajo el umbral) conserva la posición del servidor y no marca reubicada', () => {
    const r = ubicarEstacion(est(1), PLANO, { x: 0.2 + UMBRAL_REUBICACION / 2, y: 0.3 }, servidor);
    expect(r.posicionEnImagen).toEqual({ x: 0.2, y: 0.3 });
    expect(r.reubicada).toBeUndefined();
    const lejos = ubicarEstacion(est(1), PLANO, { x: 0.5, y: 0.3 }, servidor);
    expect(lejos).toMatchObject({ posicionEnImagen: { x: 0.5, y: 0.3 }, reubicada: true });
  });

  it('restaurarCamposMapa devuelve a las estaciones validadas lo que el contrato DRT descartó', () => {
    const original = ubicarEstacion(est(1), PLANO, { x: 0.5, y: 0.5 }, servidor);
    const { posicionEnImagen: _p, estacionId: _e, reubicada: _r, ...validada } = original;
    const [r] = restaurarCamposMapa([validada], [original]);
    expect(r).toMatchObject({ estacionId: E1, posicionEnImagen: { x: 0.5, y: 0.5 }, reubicada: true });
    const op = OperacionSyncSchema.parse({
      operationId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
      tipo: 'REGISTRO_ESTACION',
      agregadoId: VISITA,
      actorId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
      clienteTimestamp: '2026-11-30T10:00:00.000Z',
      payload: construirPayloadEstacionSync(r) as unknown as Record<string, unknown>,
    });
    expect((op.payload as { posicionEnImagen?: unknown }).posicionEnImagen).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe('leyenda de GAFER en los marcadores (GAF-102)', () => {
  const servidor = construirEstacionesServidor(mapaVisita(), imagen);

  it('toma del servidor el tipo (con la forma anterior como respaldo) y el estado en la visita si lo envía', () => {
    expect(servidor.map((s) => s.tipoDispositivo)).toEqual(['CEBO_RATICIDA', 'TRAMPA_SIN_ESPECIFICAR']);
    expect(servidor.every((s) => s.estadoVisita === undefined)).toBe(true);
    const conLeyenda = construirEstacionesServidor(
      {
        ...mapaVisita(),
        estaciones: mapaVisita().estaciones.map((e) => ({
          ...e,
          estacion: { ...e.estacion, tipoDispositivo: 'TRAMPA_GOLPE', estadoVisita: 'CAMBIO_CEBO' },
        })),
      } as MapaVisita,
      imagen,
    );
    expect(conLeyenda.map((s) => [s.tipoDispositivo, s.estadoVisita])).toEqual([
      ['TRAMPA_GOLPE', 'CAMBIO_CEBO'],
      ['TRAMPA_GOLPE', 'CAMBIO_CEBO'],
    ]);
  });

  it('lo que el técnico eligió en el borrador manda sobre el servidor', () => {
    const trampa = cambiarTipoDispositivoEstacion(est(2), 'TRAMPA_CAPTURA');
    expect(resolverTipoDispositivo(trampa, servidor[1])).toBe('TRAMPA_CAPTURA');
    expect(resolverTipoDispositivo(est(1), servidor[0])).toBe('CEBO_RATICIDA');
    // Una trampa de la forma anterior sin tipo elegido queda sin especificar.
    expect(resolverTipoDispositivo({ ...est(2), tipoEstacion: 'TRAMPA_MECANICA' }, undefined)).toBe('TRAMPA_SIN_ESPECIFICAR');
    expect(resolverTipoDispositivo(undefined, servidor[1])).toBe('TRAMPA_SIN_ESPECIFICAR');
  });

  it('el estado en la visita sale de lo registrado hoy; sin registro, del servidor', () => {
    const base = crearEstacionDrt(1, { estadoFisico: 'BUENAS_CONDICIONES' });
    expect(resolverEstadoVisita(base, undefined)).toBe('SIN_ACTIVIDAD');
    expect(resolverEstadoVisita({ ...base, estado: 'CON_CONSUMO', huboConsumo: true }, undefined)).toBe('CON_ACTIVIDAD');
    expect(resolverEstadoVisita({ ...base, estado: 'SIN_ACCESO' }, undefined)).toBe('SIN_INSPECCION');
    expect(resolverEstadoVisita({ ...base, estadoFisico: 'MALAS_CONDICIONES' }, undefined)).toBe('CAMBIO_CEBO');
    // Borrador recién abierto (sin estado físico): no pisa lo que dice el servidor.
    expect(resolverEstadoVisita(crearEstacionDrt(1), { ...servidor[0], estadoVisita: 'CON_ACTIVIDAD' })).toBe('CON_ACTIVIDAD');
    expect(resolverEstadoVisita(crearEstacionDrt(1), servidor[0])).toBeUndefined();
  });

  it('los marcadores llevan tipo y estado', () => {
    const { marcadores } = construirMarcadores(PLANO, [cambiarTipoDispositivoEstacion(est(2, { planoId: PLANO }), 'TRAMPA_GOMA')], servidor);
    expect(marcadores.map((m) => [m.numero, m.tipoDispositivo])).toEqual([
      [1, 'CEBO_RATICIDA'],
      [2, 'TRAMPA_GOMA'],
    ]);
  });
});
