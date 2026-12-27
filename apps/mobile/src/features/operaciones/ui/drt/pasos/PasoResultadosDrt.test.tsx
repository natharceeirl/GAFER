import { describe, expect, it, vi } from 'vitest';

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

    testRuntime.render(PasoResultadosDrt, props);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('resumen-resultados-drt')))
      .toContain('Calculado automáticamente desde estaciones');
    expect(origen().props.accessibilityLabel).toBe('Calculado automáticamente desde estaciones');
    expect(campo().props.value).toBe(String(calculados.cebosInstalados));
    expect(testRuntime.queryByTestId(idRestaurar)).toBeNull();
    (campo().props.onChangeText as (valor: string) => void)('7');
    expect(onEditar).toHaveBeenCalledWith('cebosInstalados', 7);

    testRuntime.render(PasoResultadosDrt, { ...props, manuales: ['cebosInstalados'] });
    expect(campo().props.value).toBe('7');
    expect(testRuntime.getTextContent(origen())).toBe('Editado a mano');
    const restaurar = testRuntime.getByTestId(idRestaurar);
    expect(testRuntime.getTextContent(restaurar)).toBe(`Restaurar valor automático (${calculados.cebosInstalados})`);
    (restaurar.props.onPress as () => void)();
    expect(onVolverAlCalculo).toHaveBeenCalledWith('cebosInstalados');

    testRuntime.render(PasoResultadosDrt, props);
    expect(campo().props.value).toBe(String(calculados.cebosInstalados));
    expect(testRuntime.queryByTestId(idRestaurar)).toBeNull();
    testRuntime.unmount();
  });
});
