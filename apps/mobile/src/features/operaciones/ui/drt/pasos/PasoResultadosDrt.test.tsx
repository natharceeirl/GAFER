import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));
vi.mock('../../../../../shared/ui/selector-sistema', () => ({ abrirSelectorSistema: vi.fn(() => true) }));

import { calcularResultadosDrt } from '../../../model/drt-visita';
import { crearEstacionDrt } from '../../../model/estaciones-drt';
import { PasoResultadosDrt, type PasoResultadosDrtProps } from './PasoResultadosDrt';

describe('PasoResultadosDrt', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
    vi.useRealTimers();
  });

  it('distingue el total automático, el ajuste manual y la restauración de una fila', () => {
    const calculados = calcularResultadosDrt([crearEstacionDrt(1)]);
    const onEditar = vi.fn();
    const onVolverAlCalculo = vi.fn();
    const props: PasoResultadosDrtProps = {
      calculados,
      valores: { cebosInstalados: 7 },
      manuales: [],
      tipoTrampa: undefined,
      roedoresDetectados: [],
      bloqueada: false,
      errorDe: () => null,
      onEditar,
      onVolverAlCalculo,
      onCambiarTipoTrampa: vi.fn(),
      onToggleEspecie: vi.fn(),
    };
    const campo = () => testRuntime.getByTestId('input-cebos-instalados');
    const origen = () => testRuntime.getByTestId('origen-cebosInstalados');
    const idRestaurar = 'volver-calculo-cebosInstalados';
    const textoFila = (campo: string) => testRuntime.getTextContent(testRuntime.getByTestId(`resultado-${campo}`));

    let actualizarProps!: (next: PasoResultadosDrtProps) => void;
    function Host() {
      const [actual, setActual] = testRuntime.reactMock.useState<PasoResultadosDrtProps>(props);
      actualizarProps = setActual;
      return testRuntime.reactMock.createElement(PasoResultadosDrt, actual as unknown as Record<string, unknown>);
    }

    testRuntime.render(Host);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('resumen-resultados-drt')))
      .toContain('Calculado automáticamente desde estaciones');
    expect(origen().props.accessibilityLabel).toBe('Calculado automáticamente desde estaciones');
    expect(campo().props.value).toBe(String(calculados.cebosInstalados));
    expect(testRuntime.queryByTestId(idRestaurar)).toBeNull();
    (campo().props.onChangeText as (valor: string) => void)('7');
    expect(onEditar).toHaveBeenCalledWith('cebosInstalados', 7);

    actualizarProps({ ...props, manuales: ['cebosInstalados'] });
    expect(campo().props.value).toBe('7');
    expect(testRuntime.getTextContent(origen())).toBe('Editado a mano');
    const restaurar = testRuntime.getByTestId(idRestaurar);
    expect(testRuntime.getTextContent(restaurar)).toBe(`Restaurar valor automático (${calculados.cebosInstalados})`);
    expect(restaurar.props.style).toContainEqual(expect.objectContaining({ minHeight: 48 }));
    (restaurar.props.onPress as () => void)();
    expect(onVolverAlCalculo).toHaveBeenCalledWith('cebosInstalados');

    actualizarProps(props);
    expect(campo().props.value).toBe(String(calculados.cebosInstalados));
    expect(testRuntime.queryByTestId(idRestaurar)).toBeNull();
    expect(textoFila('cebosInstalados')).toContain('Valor automático restaurado');
    expect(textoFila('cebosConsumidos')).not.toContain('Valor automático restaurado');
    expect(rnTools.alertMock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3000);
    expect(textoFila('cebosInstalados')).not.toContain('Valor automático restaurado');
  });
});
