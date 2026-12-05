import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { flushMicrotasks } from '../../../test-utils/rn-test-harness';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../test-utils/rn-test-harness');
  return {
    testRuntime: createReactTestRuntime(),
    rnTools: createReactNativeMock(),
  };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('zustand', () => testRuntime.createZustandMock());
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('../../../shared/ui/ErrorBoundary', () => ({ ErrorBoundary: ({ children }: { children?: unknown }) => children ?? null }));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));

import { useSincronizacionStore } from '../model/use-sincronizacion-store';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { BarraSincronizacion } from './BarraSincronizacion';

describe('BarraSincronizacion: datos apartados y "Reintentar"', () => {
  const reintentarFallidas = vi.fn(async () => undefined);

  beforeEach(() => {
    rnTools.reset();
    reintentarFallidas.mockClear();
    useSincronizacionStore.setState({
      sincronizando: false,
      ultimaPasada: null,
      resultados: {},
      planosPendientes: 0,
      planosConError: 0,
      operacionesFallidas: 0,
      refrescarPlanos: vi.fn(async () => undefined),
      refrescarFallidas: vi.fn(async () => undefined),
      reintentarFallidas,
    });
    useAuthStore.setState({ token: 'tok', usuario: { id: 'u1' } as never });
  });

  afterEach(() => {
    testRuntime.unmount();
  });

  it('sin datos apartados no muestra "Reintentar"', async () => {
    testRuntime.render(BarraSincronizacion, {});
    await flushMicrotasks();
    expect(testRuntime.queryByTestId('boton-reintentar-envio')).toBeNull();
  });

  it('con datos apartados muestra el aviso y "Reintentar" los reenvía con la sesión actual', async () => {
    useSincronizacionStore.setState({ operacionesFallidas: 2 });
    testRuntime.render(BarraSincronizacion, {});
    await flushMicrotasks();

    expect(testRuntime.getTextContent()).toContain('2 datos no se pudieron enviar');
    const boton = testRuntime.getByTestId('boton-reintentar-envio');
    (boton.props.onPress as () => void)();
    await flushMicrotasks();

    expect(reintentarFallidas).toHaveBeenCalledWith({ token: 'tok', usuarioId: 'u1' });
  });
});
