import { afterEach, describe, expect, it, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});
vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);

import { Button } from './Button';

describe('Button con letra grande del sistema', () => {
  afterEach(() => testRuntime.unmount());

  it('el título se achica hasta el 75 % antes de cortarse y puede ceder ancho al ícono', () => {
    testRuntime.render(Button, { titulo: 'Finalizar servicio', icono: 'confirmar', onPress: vi.fn(), testID: 'b' });
    const titulo = testRuntime.findAll((n) => n.type === 'Text')[0];
    expect(titulo.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75 });
    expect(Object.assign({}, ...[titulo.props.style].flat(9).filter(Boolean))).toMatchObject({ flexShrink: 1 });
    expect(testRuntime.getByTestId('b').props.accessibilityLabel).toBe('Finalizar servicio');
  });
});
