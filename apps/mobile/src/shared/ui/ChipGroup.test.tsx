import { describe, it, expect, afterEach, vi } from 'vitest';

const { testRuntime, rnTools, pressableMock } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../test-utils/rn-test-harness');
  const rnTools = createReactNativeMock();
  return {
    testRuntime: createReactTestRuntime(),
    rnTools,
    pressableMock: vi.fn(rnTools.rnMock.Pressable),
  };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => ({ ...rnTools.rnMock, Pressable: pressableMock }));

import type { PressableProps } from 'react-native';
import { ChipGroup } from './ChipGroup';

const OPCIONES = [
  { valor: 'ok', etiqueta: 'Sin novedad' },
  { valor: 'consumo', etiqueta: 'Con consumo', descripcion: 'Falta cebo' },
  { valor: 'dano', etiqueta: 'Dañada' },
] as const;

type Valor = (typeof OPCIONES)[number]['valor'];

function opciones() {
  return OPCIONES.map((o) => ({ ...o }));
}

describe('ChipGroup', () => {
  afterEach(() => {
    testRuntime.unmount();
    pressableMock.mockClear();
  });

  it('selección única: role radio, estado, testIDs y marca de elegido', () => {
    const onCambio = vi.fn<(v: Valor) => void>();
    testRuntime.render(ChipGroup<Valor>, {
      opciones: opciones(),
      valor: 'consumo',
      onCambio,
      testIDPrefix: 'chip',
      accesibleEtiqueta: 'Estado de la estación',
    });

    const elegido = testRuntime.getByTestId('chip-consumo');
    expect(elegido.props.accessibilityRole).toBe('radio');
    expect((elegido.props.accessibilityState as { checked: boolean }).checked).toBe(true);
    expect(testRuntime.getTextContent(elegido)).toContain('Con consumo');
    expect(testRuntime.getIconNames(elegido)).toEqual(['Check']);
    expect(testRuntime.getTextContent(elegido)).toContain('Falta cebo');

    const libre = testRuntime.getByTestId('chip-ok');
    expect((libre.props.accessibilityState as { checked: boolean }).checked).toBe(false);
    expect(testRuntime.getTextContent(libre)).toBe('Sin novedad');
    expect(testRuntime.getIconNames(libre)).toEqual([]);

    (libre.props.onPress as () => void)();
    expect(onCambio).toHaveBeenCalledWith('ok');
  });

  it('selección múltiple: role checkbox y alterna valores', () => {
    const onCambio = vi.fn<(v: Valor[]) => void>();
    testRuntime.render(ChipGroup<Valor>, {
      opciones: opciones(),
      multiple: true,
      valor: ['ok'],
      onCambio,
      testIDPrefix: 'chip',
      accesibleEtiqueta: 'Hallazgos',
    });

    const ok = testRuntime.getByTestId('chip-ok');
    expect(ok.props.accessibilityRole).toBe('checkbox');
    expect((ok.props.accessibilityState as { checked: boolean }).checked).toBe(true);

    (testRuntime.getByTestId('chip-dano').props.onPress as () => void)();
    expect(onCambio).toHaveBeenLastCalledWith(['ok', 'dano']);

    (ok.props.onPress as () => void)();
    expect(onCambio).toHaveBeenLastCalledWith([]);
  });

  it('mantiene 48 dp y aplica la escala solo mientras se presionan chips habilitados', () => {
    testRuntime.render(ChipGroup<Valor>, {
      opciones: opciones(),
      valor: 'consumo',
      onCambio: vi.fn(),
      testIDPrefix: 'chip',
      accesibleEtiqueta: 'Estado',
    });

    for (const id of ['chip-ok', 'chip-consumo']) {
      const chip = testRuntime.getByTestId(id);
      const reposo = Object.assign({}, ...(chip.props.style as object[]));
      expect(chip.type).toBe('Pressable');
      expect(reposo).toMatchObject({ minHeight: 48, minWidth: 48 });
      expect(reposo).not.toHaveProperty('transform');

      const [props] = pressableMock.mock.calls.find(([props]) => props.testID === id)!;
      const estilo = props.style as PressableProps['style'];
      expect(typeof estilo).toBe('function');
      expect(typeof estilo === 'function' && estilo({ pressed: true })).toContainEqual({
        transform: [{ scale: 0.97 }],
        opacity: 0.94,
      });
    }
  });

  it('deshabilitado no deja elegir y lo informa en el estado', () => {
    testRuntime.render(ChipGroup<Valor>, {
      opciones: opciones(),
      valor: undefined,
      onCambio: vi.fn(),
      testIDPrefix: 'chip',
      accesibleEtiqueta: 'Estado',
      deshabilitado: true,
    });
    const chip = testRuntime.getByTestId('chip-ok');
    expect(chip.props.disabled).toBe(true);
    expect((chip.props.accessibilityState as { disabled: boolean }).disabled).toBe(true);
    const [props] = pressableMock.mock.calls.find(([props]) => props.testID === 'chip-ok')!;
    const estilo = props.style as PressableProps['style'];
    expect(typeof estilo === 'function' && estilo({ pressed: true })).not.toContainEqual(
      expect.objectContaining({ transform: expect.any(Array) }),
    );
  });
});
