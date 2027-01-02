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
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));

import { ScreenHeader } from './ScreenHeader';

describe('ScreenHeader', () => {
  afterEach(() => testRuntime.unmount());

  it('el botón Volver llama a onVolver y tiene etiqueta accesible', () => {
    const onVolver = vi.fn();
    testRuntime.render(ScreenHeader, { titulo: 'Acta DRT', subtitulo: 'Sede Central', onVolver, testID: 'cab' });

    const volver = testRuntime.getByTestId('cab-volver');
    expect(volver.props.accessibilityLabel).toBe('Volver');
    expect(volver.props.accessibilityRole).toBe('button');
    expect(testRuntime.getTextContent(volver)).toBe('Volver');
    (volver.props.onPress as () => void)();
    expect(onVolver).toHaveBeenCalledTimes(1);

    const texto = testRuntime.getTextContent();
    expect(texto).toContain('Acta DRT');
    expect(texto).toContain('Sede Central');
  });

  it('en un celular girado «Volver» va solo con su ícono y conserva el nombre accesible y el subtítulo', () => {
    rnTools.setWindowDimensions(923, 411);
    testRuntime.render(ScreenHeader, { titulo: 'Acta DRT', subtitulo: 'Sede Central', onVolver: vi.fn(), testID: 'cab' });
    const volver = testRuntime.getByTestId('cab-volver');
    expect(volver.props.accessibilityLabel).toBe('Volver');
    expect(testRuntime.getTextContent(volver)).toBe('');
    expect(testRuntime.getTextContent()).toContain('Sede Central');
    rnTools.reset();
  });

  it('sin onVolver no muestra el botón y respeta el área segura superior', () => {
    testRuntime.render(ScreenHeader, { titulo: 'Agenda', testID: 'cab' });
    expect(testRuntime.queryByTestId('cab-volver')).toBeNull();
    expect(testRuntime.getByTestId('cab').props.edges).toContain('top');
  });
});
