import { describe, it, expect, afterEach, vi } from 'vitest';
import type { ActaServicioDrtBorrador } from '@gafer/contracts';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);

import { crearEstacionDrt } from '../../../model/estaciones-drt';
import { useEstacionesDrt } from './use-estaciones-drt';

let ultimo: ReturnType<typeof useEstacionesDrt> | null = null;

function Sonda(props: { autoSeleccionar?: boolean }) {
  const acta = { planillaEstaciones: [crearEstacionDrt(1, {}), crearEstacionDrt(2, {})] } as unknown as ActaServicioDrtBorrador;
  ultimo = useEstacionesDrt({
    acta,
    setActa: vi.fn(),
    estaBloqueadaRef: { current: false },
    tecnicoNombre: 'Tecnico',
    faltantes: [],
    faltantesVisibles: [],
    scrollRef: { current: null },
    autoSeleccionar: props.autoSeleccionar,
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
    expect(ultimo?.estacionSeleccionada).toBe(1);
  });

  it('celular (autoSeleccionar=false): al entrar no hay estación elegida y elegir una la fija', () => {
    testRuntime.render(Sonda, { autoSeleccionar: false });
    expect(ultimo?.estacionSeleccionada).toBeNull();
    ultimo?.elegirEstacion(1);
    expect(ultimo?.estacionSeleccionada).toBe(1);
    ultimo?.deseleccionarEstacion();
    expect(ultimo?.estacionSeleccionada).toBeNull();
  });
});
