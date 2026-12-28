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
vi.mock('./selector-sistema', () => ({ abrirSelectorSistema: vi.fn() }));

import { SelectorFecha } from './SelectorFecha';
import { abrirSelectorSistema } from './selector-sistema';

const pulsar = (id: string) => (testRuntime.getByTestId(`f-${id}`).props.onPress as () => void)();

describe('SelectorFecha', () => {
  afterEach(() => {
    testRuntime.unmount();
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it('por defecto muestra el atajo "Hoy"', () => {
    testRuntime.render(SelectorFecha, { label: 'Vence', valor: undefined, onCambio: vi.fn(), testID: 'f' });
    expect(testRuntime.queryByTestId('f-hoy')).not.toBeNull();
    expect(testRuntime.queryByTestId('f-ayer')).not.toBeNull();
    expect(testRuntime.queryByTestId('f-mas-1-anio')).toBeNull();
    expect(testRuntime.queryByTestId('f-mas-2-anios')).toBeNull();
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
    expect(testRuntime.queryByTestId('f-ayer')).toBeNull();
    expect(testRuntime.queryByTestId('f-mas-1-anio')).not.toBeNull();
    expect(testRuntime.queryByTestId('f-mas-2-anios')).not.toBeNull();
    expect(testRuntime.queryByTestId('f-abrir')).not.toBeNull();
  });

  it('Hoy y Ayer usan la fecha local, incluso al cambiar de año', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 1, 0, 15));
    const onCambio = vi.fn();
    testRuntime.render(SelectorFecha, { label: 'Visita', valor: '2026-12-29', onCambio, testID: 'f' });

    pulsar('hoy');
    pulsar('ayer');
    expect(onCambio.mock.calls).toEqual([['2027-01-01'], ['2026-12-31']]);
  });

  it('los atajos futuros suman años desde hoy y ajustan el 29 de febrero', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2028, 1, 29, 10));
    const onCambio = vi.fn();
    testRuntime.render(SelectorFecha, {
      label: 'Vence',
      valor: '2028-03-05',
      onCambio,
      atajosFuturos: true,
      testID: 'f',
    });

    pulsar('mas-1-anio');
    pulsar('mas-2-anios');
    expect(onCambio.mock.calls).toEqual([['2029-02-28'], ['2030-02-28']]);
  });

  it('permite desactivar todos los atajos y conserva el calendario nativo y Quitar', () => {
    const onCambio = vi.fn();
    const onQuitar = vi.fn();
    const abrir = vi.mocked(abrirSelectorSistema);
    abrir.mockReturnValue(true);
    testRuntime.render(SelectorFecha, {
      label: 'Vence',
      valor: '2027-06-30',
      onCambio,
      onQuitar,
      mostrarHoy: false,
      atajosFuturos: false,
      testID: 'f',
    });
    expect(testRuntime.queryByTestId('f-mas-1-anio')).toBeNull();
    expect(testRuntime.queryByTestId('f-mas-2-anios')).toBeNull();

    pulsar('abrir');
    expect(abrir).toHaveBeenCalledWith('date', new Date(2027, 5, 30), expect.any(Function), {});
    expect(onCambio).not.toHaveBeenCalled();
    abrir.mock.calls[0][2](new Date(2027, 6, 1));
    expect(onCambio).toHaveBeenCalledWith('2027-07-01');
    pulsar('quitar');
    expect(onQuitar).toHaveBeenCalledOnce();
  });

  describe('límites de fecha (0.6)', () => {
    it('pasa el mínimo y el máximo al calendario y rechaza una fecha fuera de rango con un aviso junto al campo', () => {
      const onCambio = vi.fn();
      let elegir: (d: Date) => void = () => undefined;
      vi.mocked(abrirSelectorSistema).mockImplementation((_m, _i, onElegir) => {
        elegir = onElegir;
        return true;
      });
      testRuntime.render(SelectorFecha, {
        label: 'Vencimiento', valor: undefined, onCambio, mostrarHoy: false, minimo: '2026-12-28', testID: 'f',
      });
      pulsar('abrir');
      expect(vi.mocked(abrirSelectorSistema).mock.calls[0][3]).toMatchObject({ minimo: new Date(2026, 11, 28) });

      elegir(new Date(2026, 11, 1));
      expect(onCambio).not.toHaveBeenCalled();
      expect(testRuntime.getTextContent()).toContain('La fecha no puede ser anterior al');

      elegir(new Date(2027, 5, 15));
      expect(onCambio).toHaveBeenCalledWith('2027-06-15');
    });

    it('la fecha del servicio no puede ser futura: sin atajos fuera de rango y con el máximo en el calendario', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 11, 28, 10));
      const onCambio = vi.fn();
      testRuntime.render(SelectorFecha, { label: 'Fecha', valor: '2026-12-28', onCambio, maximo: '2026-12-28', testID: 'f' });
      expect(testRuntime.queryByTestId('f-hoy')).not.toBeNull();
      pulsar('abrir');
      expect(vi.mocked(abrirSelectorSistema).mock.calls[0][3]).toMatchObject({ maximo: new Date(2026, 11, 28) });
    });

    it('un valor guardado fuera de rango se marca, para que el técnico lo corrija', () => {
      testRuntime.render(SelectorFecha, {
        label: 'Vencimiento', valor: '2020-01-01', onCambio: vi.fn(), mostrarHoy: false, minimo: '2026-12-28', testID: 'f',
      });
      expect(testRuntime.getTextContent()).toContain('La fecha no puede ser anterior al');
    });
  });
});
