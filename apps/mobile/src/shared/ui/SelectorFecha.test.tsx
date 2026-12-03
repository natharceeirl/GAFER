import { describe, it, expect, afterEach, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../test-utils/rn-test-harness');
  return {
    testRuntime: createReactTestRuntime(),
    rnTools: createReactNativeMock(),
  };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);

import { SelectorFecha } from './SelectorFecha';

describe('SelectorFecha mostrarHoy', () => {
  afterEach(() => testRuntime.unmount());

  it('por defecto muestra el atajo "Hoy"', () => {
    testRuntime.render(SelectorFecha, { label: 'Vence', valor: undefined, onCambio: vi.fn(), testID: 'f' });
    expect(testRuntime.queryByTestId('f-hoy')).not.toBeNull();
  });

  it('con mostrarHoy=false oculta "Hoy" y deja el selector', () => {
    testRuntime.render(SelectorFecha, {
      label: 'Vence',
      valor: undefined,
      onCambio: vi.fn(),
      mostrarHoy: false,
      testID: 'f',
    });
    expect(testRuntime.queryByTestId('f-hoy')).toBeNull();
    expect(testRuntime.queryByTestId('f-abrir')).not.toBeNull();
  });
});
