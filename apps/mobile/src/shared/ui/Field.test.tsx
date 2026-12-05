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

import { Field } from './Field';
import { TOKENS } from '../theme/tokens';

describe('Field', () => {
  afterEach(() => testRuntime.unmount());

  it('muestra "(obligatorio)" y la ayuda, sin error', () => {
    testRuntime.render(Field, { etiqueta: 'Lote', requerido: true, ayuda: 'Está en la etiqueta', testID: 'campo' });
    const texto = testRuntime.getTextContent();
    expect(texto).toContain('Lote');
    expect(texto).toContain('(obligatorio)');
    expect(texto).not.toContain('(*)');
    expect(texto).toContain('Está en la etiqueta');
    expect(testRuntime.queryByTestId('campo-error')).toBeNull();
  });

  it('con error: mensaje en región viva y borde rojo a la izquierda', () => {
    testRuntime.render(Field, { etiqueta: 'Lote', error: 'Escriba el lote', testID: 'campo' });
    const error = testRuntime.getByTestId('campo-error');
    expect(testRuntime.getTextContent(error)).toBe('Escriba el lote');
    expect(error.props.accessibilityLiveRegion).toBe('polite');

    const contenedor = testRuntime.getByTestId('campo');
    const estilos = (contenedor.props.style as Array<Record<string, unknown> | null>).filter(Boolean);
    expect(estilos).toContainEqual(
      expect.objectContaining({ borderLeftWidth: 3, borderLeftColor: TOKENS.rojo }),
    );
  });
});
