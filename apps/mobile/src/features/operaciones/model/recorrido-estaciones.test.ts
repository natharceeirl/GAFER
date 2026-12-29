import { describe, expect, it } from 'vitest';
import type { ImagenDelPlano, InspeccionRegistrada, MapaVisita } from '@gafer/contracts';
import { LEYENDA_ESTADO_VISITA } from '@gafer/contracts';
import { claveEstacion, crearEstacionDrt } from './estaciones-drt';
import { construirEstacionesServidor, construirMarcadores, type EstacionMapa, type EstacionServidor } from './mapa-estaciones';
import { ESCALA_MIN, escalaParaEnfocar, escalaQueMuestraVecinas, vistaCentradaEn } from './mapa-geometria';
import {
  contarRevisadas,
  disposicionRecorrido,
  estacionesParaVincular,
  estacionRevisada,
  historialReciente,
  siguientePendiente,
} from './recorrido-estaciones';

const PLANO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const E1 = 'e1111111-1111-4111-8111-111111111111';

const pendiente = (n: number) => crearEstacionDrt(n);
const revisada = (n: number) => crearEstacionDrt(n, { estadoFisico: 'BUENAS_CONDICIONES' });

const insp = (fecha: string, extra: Partial<InspeccionRegistrada> = {}): InspeccionRegistrada => ({ fecha, huboConsumo: false, ...extra });

describe('disposición del recorrido', () => {
  it('celular vertical estrecho: plano arriba; tablet (>= 768 dp) o apaisado: dos columnas', () => {
    expect(disposicionRecorrido(400, 800)).toBe('celular');
    expect(disposicionRecorrido(767, 1200)).toBe('celular');
    expect(disposicionRecorrido(768, 1024)).toBe('tablet');
    expect(disposicionRecorrido(1600, 2560)).toBe('tablet');
    expect(disposicionRecorrido(800, 400)).toBe('tablet');
  });
});

describe('estaciones revisadas en esta visita', () => {
  it('"sin actividad" por sí solo no cuenta: es el valor con que nace la estación', () => {
    expect(estacionRevisada(pendiente(1))).toBe(false);
    expect(estacionRevisada(revisada(1))).toBe(true);
    expect(estacionRevisada({ ...pendiente(1), estado: 'SIN_ACCESO' })).toBe(true);
    expect(estacionRevisada({ ...pendiente(1), estado: 'EXTRAVIADA' })).toBe(true);
    expect(estacionRevisada({ ...pendiente(1), estado: 'CON_CONSUMO', huboConsumo: true })).toBe(true);
    expect(estacionRevisada({ ...pendiente(1), retirada: true })).toBe(true);
  });

  it('el contador cuenta revisadas sobre el total sin las retiradas', () => {
    const lista = [revisada(1), pendiente(2), { ...pendiente(3), estado: 'SIN_ACCESO' as const }, { ...pendiente(4), retirada: true }];
    expect(contarRevisadas(lista)).toEqual({ revisadas: 2, total: 3 });
    expect(contarRevisadas([])).toEqual({ revisadas: 0, total: 0 });
  });
});

describe('siguiente pendiente', () => {
  // Sin plano: la clave es `#N`.
  const k = (n: number) => claveEstacion({ numero: n });
  const lista = [pendiente(1), revisada(2), pendiente(3), pendiente(5), revisada(6)];

  it('es la siguiente sin revisar por número, sin devolver la elegida', () => {
    expect(siguientePendiente(lista, k(1))).toBe(k(3));
    expect(siguientePendiente(lista, k(3))).toBe(k(5));
    expect(siguientePendiente(lista, k(2))).toBe(k(3));
  });

  it('da la vuelta al principio y responde null si no queda otra', () => {
    expect(siguientePendiente(lista, k(5))).toBe(k(1));
    expect(siguientePendiente([pendiente(1)], k(1))).toBeNull();
    expect(siguientePendiente([revisada(1), revisada(2)], k(1))).toBeNull();
    expect(siguientePendiente(lista, null)).toBe(k(1));
  });

  it('salta las retiradas', () => {
    expect(siguientePendiente([pendiente(1), { ...pendiente(2), retirada: true }, pendiente(3)], k(1))).toBe(k(3));
  });

  describe('con planos: el número se repite entre planos', () => {
    const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const en = (planoId: string | undefined, e: ReturnType<typeof pendiente>) => ({ ...e, planoId });
    const kp = (planoId: string, n: number) => claveEstacion({ planoId, numero: n });
    const orden = [A, B];
    const planos = [en(A, pendiente(1)), en(A, pendiente(2)), en(B, pendiente(1)), en(B, pendiente(2)), en(undefined, pendiente(2))];

    it('recorre solo el plano de la estación elegida mientras queden pendientes en él', () => {
      expect(siguientePendiente(planos, kp(A, 1), orden)).toBe(kp(A, 2));
      expect(siguientePendiente(planos, kp(B, 1), orden)).toBe(kp(B, 2));
    });

    it('al final del plano salta al siguiente plano con pendientes (y no al mismo número del otro plano por error)', () => {
      expect(siguientePendiente(planos, kp(A, 2), orden)).toBe(kp(B, 1));
      expect(siguientePendiente(planos, kp(B, 2), orden)).toBe(claveEstacion({ numero: 2 }));
      const sinB = [en(A, pendiente(1)), en(A, pendiente(2)), en(B, revisada(1))];
      expect(siguientePendiente(sinB, kp(A, 2), orden)).toBe(kp(A, 1)); // sin pendientes en otros planos: da la vuelta
    });

    it('si la estación elegida es de otro plano que el activo, parte del plano activo', () => {
      expect(siguientePendiente(planos, kp(A, 2), orden, B)).toBe(kp(B, 1));
      expect(siguientePendiente(planos, kp(B, 1), orden, A)).toBe(kp(A, 1));
    });

    it('sin elegida empieza por el primer plano con pendientes', () => {
      expect(siguientePendiente(planos, null, orden)).toBe(kp(A, 1));
      expect(siguientePendiente([en(A, revisada(1)), en(B, pendiente(3))], null, orden)).toBe(kp(B, 3));
    });
  });
});

describe('historial de las últimas inspecciones', () => {
  it('toma las 3 últimas, de la más antigua a la más reciente, con su color y texto', () => {
    const h = historialReciente([
      insp('2026-12-03', { estadoEstacion: 'SIN_ACCESO' }),
      insp('2026-09-01'),
      insp('2026-10-12'),
      insp('2026-11-15', { huboConsumo: true, porcentajeConsumo: 50 }),
    ]);
    expect(h.map((x) => `${x.fecha} ${x.texto}`)).toEqual(['12/10 sin consumo', '15/11 50%', '03/12 sin acceso']);
    expect(h.map((x) => x.estado)).toEqual(['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION']);
    expect(LEYENDA_ESTADO_VISITA[h[2].estado].color).toBe('#f3e3b5');
  });

  it('distingue captura de trampa, extraviada y cambio de cebo; sin datos no devuelve nada', () => {
    const h = historialReciente([
      insp('2026-10-01', { huboConsumo: true }),
      insp('2026-10-02', { estadoEstacion: 'EXTRAVIADA' }),
      insp('2026-10-03', { estadoFisico: 'MALAS_CONDICIONES' }),
    ]);
    expect(h.map((x) => x.texto)).toEqual(['con captura', 'extraviada', 'cambio de cebo']);
    expect(historialReciente([])).toEqual([]);
    expect(historialReciente(undefined)).toEqual([]);
  });

  it('el historial del mapa de la visita anterior llega a la estación del servidor (solo si lo trae)', () => {
    const imagen: ImagenDelPlano = {
      version: 1,
      url: 'https://s3/img',
      contentType: 'image/jpeg',
      vigenteDesde: '2026-11-01',
      ubicaciones: [{ estacionId: E1, posicion: { x: 0.2, y: 0.3 } }],
    };
    const base = { posicion: { x: 0, y: 0 }, reubicadaDesde: null, instaladaEnVisita: false, reubicaciones: [], consumosSeguidos: 0 };
    const estacion = { id: E1, numero: 1, tipoEstacion: 'CEBO_RATICIDA', colorIcono: 'VERDE', colorAura: 'SIN_COLOR' };
    const mapa = (historial: InspeccionRegistrada[]) =>
      ({ planoId: PLANO, visitaId: 'f', fecha: '2026-11-01', estaciones: [{ ...base, estacion, historial }], resumen: {}, irradiacion: [], imagen: null }) as unknown as MapaVisita;
    expect(construirEstacionesServidor(mapa([insp('2026-10-12')]), imagen)[0].historial).toHaveLength(1);
    expect(construirEstacionesServidor(mapa([]), imagen)[0]).not.toHaveProperty('historial');
  });
});

describe('vinculación automática en monitoreo', () => {
  const servidor = (numero: number, conPosicion = true): EstacionServidor => ({
    estacionId: `e${numero}`,
    numero,
    tipoEstacion: 'CEBO_RATICIDA',
    colorIcono: 'VERDE',
    colorAura: 'SIN_COLOR',
    tipoDispositivo: 'CEBO_RATICIDA',
    posicion: conPosicion ? { x: 0.5, y: 0.5 } : null,
  });

  it('propone las del servidor que el borrador no tiene, también las que perdieron su lugar en el plano', () => {
    const s = [servidor(1), servidor(2), servidor(3, false)];
    expect(estacionesParaVincular([], s, PLANO).map((x) => x.numero)).toEqual([1, 2, 3]);
    expect(estacionesParaVincular([{ ...pendiente(1), planoId: PLANO }], s, PLANO).map((x) => x.numero)).toEqual([2, 3]);
  });

  it('compara por plano y número: la 1 de otro plano o sin plano no cuenta como la de este', () => {
    const s = [servidor(1), servidor(2)];
    const otro = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const borrador = [{ ...pendiente(1), planoId: otro }, pendiente(2)];
    expect(estacionesParaVincular(borrador, s, PLANO).map((x) => x.numero)).toEqual([1, 2]);
  });

  it('es idempotente: con todas ya en el borrador (incluso retiradas) no queda nada por vincular', () => {
    const s = [servidor(1), servidor(2)];
    expect(estacionesParaVincular([{ ...pendiente(1), planoId: PLANO }, { ...pendiente(2), planoId: PLANO, retirada: true }], s, PLANO)).toEqual([]);
  });
});

describe('marcadores del recorrido', () => {
  const borrador = (n: number, extra: Partial<EstacionMapa> = {}): EstacionMapa => ({
    ...crearEstacionDrt(n),
    planoId: PLANO,
    posicionEnImagen: { x: 0.1 * n, y: 0.5 },
    ...extra,
  });

  it('marca como pendientes las no revisadas (y las del servidor sin vincular) solo si se pide', () => {
    const lista = [borrador(1, { estadoFisico: 'BUENAS_CONDICIONES' }), borrador(2)];
    const normal = construirMarcadores(PLANO, lista, []).marcadores;
    expect(normal.every((m) => m.pendiente === undefined)).toBe(true);
    const r = construirMarcadores(PLANO, lista, [], { marcarPendientes: true }).marcadores;
    expect(r.map((m) => [m.numero, m.pendiente])).toEqual([
      [1, false],
      [2, true],
    ]);
  });

  it('oculta las retiradas (también la del servidor) solo si se pide', () => {
    const lista = [borrador(1), borrador(2, { retirada: true })];
    expect(construirMarcadores(PLANO, lista, []).marcadores.map((m) => m.numero)).toEqual([1, 2]);
    expect(construirMarcadores(PLANO, lista, [], { ocultarRetiradas: true }).marcadores.map((m) => m.numero)).toEqual([1]);
  });
});

describe('zoom al enfocar una estación', () => {
  it('conserva el zoom si ya es >= 1.5x', () => {
    expect(escalaParaEnfocar(1.5, false)).toBe(1.5);
    expect(escalaParaEnfocar(3.4, false)).toBe(3.4);
  });

  it('lleva a 2x un zoom menor a 1.5x, sin pasar de ahí', () => {
    expect(escalaParaEnfocar(1, false)).toBe(2);
    expect(escalaParaEnfocar(1.49, false)).toBe(2);
  });

  it('con zoom manual solo centra, incluso si alejó a propósito', () => {
    expect(escalaParaEnfocar(1, true)).toBe(1);
    expect(escalaParaEnfocar(1.2, true)).toBe(1.2);
  });

  it('la cámara resultante centra la estación con el zoom decidido', () => {
    const rect = { x: 0, y: 0, ancho: 400, alto: 400 };
    const v = vistaCentradaEn({ x: 0.5, y: 0.5 }, rect, 400, 400, 1, escalaParaEnfocar(1, false));
    expect(v).toEqual({ escala: 2, tx: -200, ty: -200 });
    const manual = vistaCentradaEn({ x: 0.5, y: 0.5 }, rect, 400, 400, 1.2, escalaParaEnfocar(1.2, true));
    expect(manual.escala).toBe(1.2);
    // (200 * 1.2) + tx = 200
    expect(manual.tx).toBeCloseTo(-40);
  });
});

describe('el zoom al enfocar deja ver las estaciones vecinas', () => {
  const rect = { x: 0, y: 0, ancho: 400, alto: 400 };

  it('sin vecinas no hay tope', () => {
    expect(escalaQueMuestraVecinas({ x: 0.5, y: 0.5 }, [], rect, 400, 400)).toBe(Infinity);
  });

  it('el tope deja la vecina más cercana dentro del visor, con margen para su marcador', () => {
    // Vecina a 100 dp en x: a escala e queda a 100*e del centro; debe caber en 200 - 32 (margen) => e <= 1.68.
    const tope = escalaQueMuestraVecinas({ x: 0.5, y: 0.5 }, [{ x: 0.75, y: 0.5 }], rect, 400, 400);
    expect(tope).toBeCloseTo(1.68);
  });

  it('cuenta las dos vecinas más cercanas, no las lejanas', () => {
    const tope = escalaQueMuestraVecinas(
      { x: 0.5, y: 0.5 },
      [{ x: 0.55, y: 0.5 }, { x: 0.5, y: 0.6 }, { x: 0.99, y: 0.99 }],
      rect,
      400,
      400,
    );
    // La segunda vecina está a 40 dp en y: (200 - 32) / 40 = 4.2; la lejana no limita.
    expect(tope).toBeCloseTo(4.2);
  });

  it('nunca baja de la escala mínima aunque la vecina esté en el borde opuesto', () => {
    expect(escalaQueMuestraVecinas({ x: 0, y: 0 }, [{ x: 1, y: 1 }], rect, 400, 400)).toBe(ESCALA_MIN);
  });

  it('con vecinas cerca el enfoque automático no pasa del tope', () => {
    expect(escalaParaEnfocar(1, false, 1.3)).toBeCloseTo(1.3);
    // Ya acercado por un enfoque anterior (no por el usuario): se aleja hasta el tope.
    expect(escalaParaEnfocar(2, false, 1.3)).toBeCloseTo(1.3);
    // Tope holgado: el objetivo de siempre.
    expect(escalaParaEnfocar(1, false, 5)).toBe(2);
  });

  it('con zoom manual el tope no cambia nada: solo centra', () => {
    expect(escalaParaEnfocar(3, true, 1.3)).toBe(3);
  });
});

describe('centrar el plano en una estación', () => {
  it('deja la estación en el centro del visor con al menos el zoom pedido', () => {
    const rect = { x: 0, y: 0, ancho: 400, alto: 400 };
    const v = vistaCentradaEn({ x: 0.5, y: 0.5 }, rect, 400, 400, 1, 2);
    expect(v.escala).toBe(2);
    // (200 * 2) + tx = 200
    expect(v.tx).toBe(-200);
    expect(v.ty).toBe(-200);
  });

  it('no deja salir la imagen del visor cuando la estación está en el borde y conserva un zoom mayor', () => {
    const rect = { x: 0, y: 0, ancho: 400, alto: 400 };
    const v = vistaCentradaEn({ x: 0, y: 0 }, rect, 400, 400, 3, 2);
    expect(v).toEqual({ escala: 3, tx: 0, ty: 0 });
  });
});
