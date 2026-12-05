import { describe, it, expect, afterEach, vi } from 'vitest';
import type { ActaServicioDrtBorrador } from '@gafer/contracts';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);

import { claveEstacion, crearEstacionDrt } from '../../../model/estaciones-drt';
import type { Faltante } from '../../../model/acta-faltantes';
import { useEstacionesDrt } from './use-estaciones-drt';

let ultimo: ReturnType<typeof useEstacionesDrt> | null = null;

const PLANTA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ALMACEN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const en = (planoId: string | undefined, numero: number) => ({ ...crearEstacionDrt(numero, {}), planoId });
const k = (planoId: string | undefined, numero: number) => claveEstacion({ planoId, numero });

interface SondaProps {
  autoSeleccionar?: boolean;
  estaciones?: ReturnType<typeof en>[];
  faltantes?: Faltante[];
  setActa?: (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => void;
  onClaveCambiada?: (anterior: string, nueva: string) => void;
}

function Sonda(props: SondaProps) {
  const acta = { planillaEstaciones: props.estaciones ?? [crearEstacionDrt(1, {}), crearEstacionDrt(2, {})] } as unknown as ActaServicioDrtBorrador;
  const faltantes = props.faltantes ?? [];
  ultimo = useEstacionesDrt({
    acta,
    setActa: (props.setActa ?? vi.fn()) as never,
    estaBloqueadaRef: { current: false },
    tecnicoNombre: 'Tecnico',
    faltantes,
    faltantesVisibles: faltantes,
    scrollRef: { current: null },
    autoSeleccionar: props.autoSeleccionar,
    onClaveCambiada: props.onClaveCambiada,
  });
  return { type: 'View', props: {}, children: [] };
}

describe('useEstacionesDrt: elección automática de estación', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
    ultimo = null;
  });

  it('por defecto elige sola la primera estación', () => {
    testRuntime.render(Sonda, {});
    expect(ultimo?.estacionSeleccionada).toBe(k(undefined, 1));
  });

  it('celular (autoSeleccionar=false): al entrar no hay estación elegida y elegir una la fija', () => {
    testRuntime.render(Sonda, { autoSeleccionar: false });
    expect(ultimo?.estacionSeleccionada).toBeNull();
    ultimo?.elegirEstacion(k(undefined, 1));
    expect(ultimo?.estacionSeleccionada).toBe(k(undefined, 1));
    ultimo?.deseleccionarEstacion();
    expect(ultimo?.estacionSeleccionada).toBeNull();
  });
});

describe('useEstacionesDrt: la identidad de una estación es (plano, número)', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
    ultimo = null;
  });
  // Planta y Almacén tienen cada una su 1, 2 y 3; hay además dos sin plano.
  const estaciones = () => [en(PLANTA, 1), en(PLANTA, 2), en(PLANTA, 3), en(ALMACEN, 1), en(ALMACEN, 2), en(undefined, 1), en(undefined, 2)];

  it('elegir la 2 de Planta deja la 2 de Planta como activa, no la de Almacén', () => {
    testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: estaciones() });
    ultimo?.elegirEstacion(k(PLANTA, 2));
    expect(ultimo?.estacionActiva?.planoId).toBe(PLANTA);
    expect(ultimo?.estacionActiva?.numero).toBe(2);
    ultimo?.elegirEstacion(k(ALMACEN, 2));
    expect(ultimo?.estacionActiva?.planoId).toBe(ALMACEN);
  });

  it('las flechas ‹ › recorren solo el plano de la estación elegida', () => {
    testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: estaciones() });
    ultimo?.elegirEstacion(k(PLANTA, 3));
    expect(ultimo?.vecinas).toEqual({ anterior: k(PLANTA, 2), siguiente: null });
    ultimo?.elegirEstacion(k(ALMACEN, 1));
    expect(ultimo?.vecinas).toEqual({ anterior: null, siguiente: k(ALMACEN, 2) });
    ultimo?.elegirEstacion(k(undefined, 1));
    expect(ultimo?.vecinas).toEqual({ anterior: null, siguiente: k(undefined, 2) });
  });

  it('los faltantes y sus mensajes se atribuyen a la estación con su plano, no al número', () => {
    const faltantes: Faltante[] = [
      { campo: `estacion.${k(PLANTA, 2)}`, seccion: 8, etiqueta: 'Estación #2', mensaje: 'Falta el estado físico' },
    ];
    testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: estaciones(), faltantes });
    expect(ultimo?.faltantesPorEstacion.get(k(PLANTA, 2))).toBe(1);
    expect(ultimo?.faltantesPorEstacion.has(k(ALMACEN, 2))).toBe(false);
    ultimo?.elegirEstacion(k(ALMACEN, 2));
    expect(ultimo?.mensajesEstacionActiva).toEqual([]);
    ultimo?.elegirEstacion(k(PLANTA, 2));
    expect(ultimo?.mensajesEstacionActiva).toEqual(['Falta el estado físico']);
    expect(ultimo?.resumenEstaciones.incompletas).toBe(1);
  });

  it('un cambio de estado afecta solo a la estación con esa clave', () => {
    let acta = { planillaEstaciones: estaciones() } as unknown as ActaServicioDrtBorrador;
    const setActa = (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
      acta = cambio(acta);
    };
    testRuntime.render(Sonda, { estaciones: estaciones(), setActa });
    ultimo?.accionesEstacion.cambiarEstado(k(PLANTA, 2), 'SIN_ACCESO');
    const estado = (planoId: string | undefined, numero: number) => acta.planillaEstaciones.find((e) => e.numero === numero && e.planoId === planoId)?.estado;
    expect(estado(PLANTA, 2)).toBe('SIN_ACCESO');
    expect(estado(ALMACEN, 2)).toBe('SIN_ACTIVIDAD');
    expect(estado(undefined, 2)).toBe('SIN_ACTIVIDAD');
  });

  it('retirar quita solo la estación con esa clave', () => {
    let acta = { planillaEstaciones: estaciones() } as unknown as ActaServicioDrtBorrador;
    const setActa = (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
      acta = cambio(acta);
    };
    testRuntime.render(Sonda, { estaciones: estaciones(), setActa });
    ultimo?.retirarEstacion(k(PLANTA, 2), false);
    expect(acta.planillaEstaciones).toHaveLength(6);
    expect(acta.planillaEstaciones.some((e) => e.planoId === PLANTA && e.numero === 2)).toBe(false);
    expect(acta.planillaEstaciones.some((e) => e.planoId === ALMACEN && e.numero === 2)).toBe(true);
  });

  it('agregar desde la Lista numera entre las estaciones sin plano, no con el máximo global', () => {
    let acta = { planillaEstaciones: [en(PLANTA, 1), en(PLANTA, 2), en(PLANTA, 3), en(PLANTA, 4), en(undefined, 1), en(undefined, 2)] } as unknown as ActaServicioDrtBorrador;
    const setActa = (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
      acta = cambio(acta);
    };
    testRuntime.render(Sonda, { estaciones: acta.planillaEstaciones as never, setActa });
    ultimo?.agregarEstaciones(2);
    const sinPlano = acta.planillaEstaciones.filter((e) => !e.planoId).map((e) => e.numero);
    expect(sinPlano).toEqual([1, 2, 3, 4]);
    expect(acta.planillaEstaciones.filter((e) => e.planoId === PLANTA)).toHaveLength(4);
  });

  it('crear sobre el plano no choca con el mismo número de otro plano', () => {
    let acta = { planillaEstaciones: [en(ALMACEN, 2)] } as unknown as ActaServicioDrtBorrador;
    const setActa = (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
      acta = cambio(acta);
    };
    testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: acta.planillaEstaciones as never, setActa });
    ultimo?.crearEstacionEnMapa({ numero: 2, tipoDispositivo: 'CEBO_RATICIDA', planoId: PLANTA, posicion: { x: 0.1, y: 0.1 } });
    expect(acta.planillaEstaciones.map((e) => `${e.planoId}#${e.numero}`).sort()).toEqual([`${ALMACEN}#2`, `${PLANTA}#2`].sort());
    // La misma clave no se duplica.
    ultimo?.crearEstacionEnMapa({ numero: 2, tipoDispositivo: 'CEBO_RATICIDA', planoId: PLANTA, posicion: { x: 0.2, y: 0.2 } });
    expect(acta.planillaEstaciones).toHaveLength(2);
  });

  it('ubicar en un plano una estación sin plano cuyo número ya existe lo renumera al siguiente libre del plano', () => {
    let acta = { planillaEstaciones: [en(PLANTA, 1), en(PLANTA, 2), en(undefined, 2)] } as unknown as ActaServicioDrtBorrador;
    const setActa = (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
      acta = cambio(acta);
    };
    testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: acta.planillaEstaciones as never, setActa });
    ultimo?.elegirEstacion(k(undefined, 2));
    ultimo?.ubicarEstacionEnPlano(k(undefined, 2), PLANTA, { x: 0.3, y: 0.3 }, []);
    const claves = acta.planillaEstaciones.map((e) => k(e.planoId, e.numero)).sort();
    expect(claves).toEqual([k(PLANTA, 1), k(PLANTA, 2), k(PLANTA, 3)].sort());
    expect((acta.planillaEstaciones.find((e) => e.numero === 3) as { posicionEnImagen?: unknown })?.posicionEnImagen).toEqual({ x: 0.3, y: 0.3 });
  });

  it('ubicar una estación sin plano avisa el cambio de clave (renumerada o no) para que sus datos aparte la sigan', () => {
    let acta = { planillaEstaciones: [en(PLANTA, 1), en(PLANTA, 2), en(undefined, 2), en(undefined, 7)] } as unknown as ActaServicioDrtBorrador;
    const setActa = (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
      acta = cambio(acta);
    };
    const onClaveCambiada = vi.fn();
    testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: acta.planillaEstaciones as never, setActa, onClaveCambiada });
    ultimo?.ubicarEstacionEnPlano(k(undefined, 2), PLANTA, { x: 0.3, y: 0.3 }, []);
    expect(onClaveCambiada).toHaveBeenLastCalledWith(k(undefined, 2), k(PLANTA, 3));
    ultimo?.ubicarEstacionEnPlano(k(undefined, 7), PLANTA, { x: 0.4, y: 0.4 }, []);
    expect(onClaveCambiada).toHaveBeenLastCalledWith(k(undefined, 7), k(PLANTA, 7));
    expect(onClaveCambiada).toHaveBeenCalledTimes(2);
  });

  it('mover una estación que ya es del plano no cambia su clave ni lo avisa', () => {
    let acta = { planillaEstaciones: [en(PLANTA, 1)] } as unknown as ActaServicioDrtBorrador;
    const setActa = (cambio: (prev: ActaServicioDrtBorrador) => ActaServicioDrtBorrador) => {
      acta = cambio(acta);
    };
    const onClaveCambiada = vi.fn();
    testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: acta.planillaEstaciones as never, setActa, onClaveCambiada });
    ultimo?.ubicarEstacionEnPlano(k(PLANTA, 1), PLANTA, { x: 0.3, y: 0.3 }, []);
    expect(onClaveCambiada).not.toHaveBeenCalled();
  });

  it('dos estaciones con la misma clave (borrador viejo) no hacen fallar el hook', () => {
    expect(() => testRuntime.render(Sonda, { autoSeleccionar: false, estaciones: [en(PLANTA, 2), en(PLANTA, 2)] })).not.toThrow();
    ultimo?.elegirEstacion(k(PLANTA, 2));
    expect(ultimo?.estacionActiva?.numero).toBe(2);
    expect(ultimo?.vecinas).toEqual({ anterior: null, siguiente: k(PLANTA, 2) });
  });
});
