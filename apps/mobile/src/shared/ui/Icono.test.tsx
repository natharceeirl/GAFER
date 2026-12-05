import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReactTestRuntime } from '../../test-utils/rn-test-harness';

const testRuntime = createReactTestRuntime();
vi.mock('react', () => testRuntime.reactMock);

import { Icono, ICONOS, TAMANOS_ICONO } from './Icono';

describe('Icono', () => {
  afterEach(() => testRuntime.unmount());

  it('pinta el ícono pedido con tamaño de token, trazo 2 y color del tema, oculto al lector de pantalla', () => {
    testRuntime.render(Icono, { nombre: 'guardar', testID: 'ico' });
    const nodo = testRuntime.getByTestId('ico');
    expect(testRuntime.getIconNames()).toEqual(['Save']);
    expect(nodo.props.size).toBe(TAMANOS_ICONO.md);
    expect(nodo.props.strokeWidth).toBe(2);
    expect(nodo.props.color).toBe('#0f1110');
    expect(nodo.props.accessibilityElementsHidden).toBe(true);
    expect(nodo.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('en tamaño grande afina el trazo y acepta un color propio', () => {
    testRuntime.render(Icono, { nombre: 'info', tamano: 'lg', color: '#ffffff', testID: 'ico' });
    const nodo = testRuntime.getByTestId('ico');
    expect(nodo.props.size).toBe(24);
    expect(nodo.props.strokeWidth).toBe(1.75);
    expect(nodo.props.color).toBe('#ffffff');
  });

  it('el mapa cerrado tiene un componente por cada nombre', () => {
    for (const nombre of Object.keys(ICONOS) as (keyof typeof ICONOS)[]) {
      expect(typeof ICONOS[nombre]).toBe('function');
    }
  });
});
