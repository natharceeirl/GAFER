import { afterEach, describe, expect, it, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});
vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'View' }));
vi.mock('expo-status-bar', () => ({ StatusBar: 'View' }));
vi.mock('../../../shared/ui/selector-sistema', () => ({ abrirSelectorSistema: vi.fn(() => true) }));

import { SelectorLote, textoLotesActualizados, type SelectorLoteProps } from './SelectorLote';

const HOY = '2026-12-28';
const l = (lote: string, fechaVencimiento?: string) => ({ lote, cantidadDisponible: 5, unidadMedida: 'BLOQUE', ...(fechaVencimiento ? { fechaVencimiento } : {}) });
const testIDs = { grupo: 'g', opcion: 'o', entrada: 'e', vencimiento: 'v', aviso: 'a' };

function abrir(extra: Partial<SelectorLoteProps>) {
  const onCambiar = vi.fn();
  testRuntime.render(SelectorLote, { titulo: 'Lote', lote: '', hoy: HOY, onCambiar, testIDs, ...extra });
  return onCambiar;
}
const tocar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
const texto = (id: string) => testRuntime.getTextContent(testRuntime.getByTestId(id));

describe('SelectorLote', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
  });

  it('un lote vencido se puede elegir y se avisa con claridad', () => {
    const inventario = [l('OK', '2027-01-31'), l('VIEJO', '2026-01-31')];
    const onCambiar = abrir({ inventario, lote: 'OK', vencimiento: '2027-01-31' });
    expect(texto('o-VIEJO')).toContain('VENCIDO el');
    tocar('o-VIEJO');
    expect(onCambiar).toHaveBeenCalledWith({ lote: 'VIEJO', vencimiento: '2026-01-31' });
    testRuntime.unmount();
    abrir({ inventario, lote: 'VIEJO', vencimiento: '2026-01-31' });
    expect(texto('a')).toContain('LOTE VENCIDO');
    expect(testRuntime.queryByTestId('v-fuera-de-rango')).toBeNull();
  });

  it('un lote manual vencido admite su fecha pasada (no hay fecha mínima)', () => {
    abrir({ inventario: [l('OK', '2027-01-31')], lote: 'DEL-ENVASE', vencimiento: '2026-01-31' });
    expect(testRuntime.getByTestId('e').props.value).toBe('DEL-ENVASE');
    expect(texto('a')).toContain('LOTE VENCIDO');
    expect(testRuntime.queryByTestId('v-fuera-de-rango')).toBeNull();
  });

  it('con muchos lotes muestra los que vencen antes y el elegido; «Ver los N lotes» abre el resto', () => {
    const inventario = [1, 2, 3, 4, 5, 6].map((n) => l(`L${n}`, `2027-0${n}-28`));
    abrir({ inventario, lote: 'L6', vencimiento: '2027-06-28' });
    expect(testRuntime.queryByTestId('o-L1')).not.toBeNull();
    expect(testRuntime.queryByTestId('o-L5')).toBeNull();
    expect(testRuntime.queryByTestId('o-L6')).not.toBeNull();
    tocar('o-ver-todos');
    expect(testRuntime.queryByTestId('o-L5')).not.toBeNull();
  });

  it('sin inventario descargado se escribe el lote del envase, sin avisos', () => {
    const onCambiar = abrir({});
    expect(testRuntime.queryByTestId('g')).toBeNull();
    expect(testRuntime.queryByTestId('a')).toBeNull();
    (testRuntime.getByTestId('e').props.onChangeText as (t: string) => void)('L-1');
    expect(onCambiar).toHaveBeenCalledWith({ lote: 'L-1', vencimiento: undefined });
  });

  it('dice que el saldo ya descuenta lo que el teléfono no ha enviado, y avisa si con eso el lote se agotó', () => {
    const inventario = [
      { ...l('A', '2027-01-31'), cantidadDisponible: 30, unidadMedida: 'L', sinEnviar: 5 },
      { ...l('B', '2027-02-28'), cantidadDisponible: 0, unidadMedida: 'L', sinEnviar: 8 },
      { ...l('C', '2027-03-31'), cantidadDisponible: 12, unidadMedida: 'L' },
    ];
    abrir({ inventario, lote: 'A', vencimiento: '2027-01-31' });
    expect(texto('o-A')).toContain('Saldo 30 L, con lo que aún no se envía');
    expect(texto('o-C')).toContain('Saldo 12 L');
    expect(texto('o-C')).not.toContain('aún no se envía');
    expect(testRuntime.queryByTestId('a-saldo')).toBeNull();
    testRuntime.unmount();
    const onCambiar = abrir({ inventario, lote: 'B', vencimiento: '2027-02-28' });
    expect(texto('a-saldo')).toContain('este lote ya no tiene saldo');
    // Avisa, no cambia el lote por su cuenta.
    expect(onCambiar).not.toHaveBeenCalled();
  });

  it('dice cuándo se recibió el inventario', () => {
    expect(textoLotesActualizados(new Date(2026, 11, 28, 9, 5).toISOString())).toBe('Inventario recibido el 28/12 a las 09:05');
    expect(textoLotesActualizados(undefined)).toBeNull();
    expect(textoLotesActualizados('x')).toBeNull();
  });
});
