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

function crearProps(): PasoResultadosDrtProps {
  return {
    calculados: calcularResultadosDrt([crearEstacionDrt(1)]),
    valores: { cebosInstalados: 7 },
    manuales: [],
    tipoTrampa: undefined,
    roedoresDetectados: [],
    bloqueada: false,
    errorDe: () => null,
    onEditar: vi.fn(),
    onVolverAlCalculo: vi.fn(),
    onCambiarTipoTrampa: vi.fn(),
    onToggleEspecie: vi.fn(),
  };
}

const tocar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
const texto = (id: string) => testRuntime.getTextContent(testRuntime.getByTestId(id));

describe('PasoResultadosDrt', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
    vi.useRealTimers();
  });

  it('muestra los cinco totales calculados y permite abrir y ocultar el ajuste', () => {
    const props = crearProps();
    testRuntime.render(PasoResultadosDrt, {
      ...props,
      roedoresDetectados: ['R_RATTUS'],
      onCambiarCaptura: vi.fn(),
    });

    const filas = [
      ['cebosInstalados', 'Cebos instalados', 'input-cebos-instalados'],
      ['cebosConsumidos', 'Cebos consumidos', 'input-cebos-consumidos'],
      ['cebosRepuestos', 'Cebos repuestos', 'input-cebos-repuestos'],
      ['trampasInstaladas', 'Trampas instaladas', 'input-trampas-instaladas'],
      ['trampasActivadas', 'Trampas activadas', 'input-trampas-activadas'],
    ] as const;
    expect(texto('resumen-resultados-drt')).toContain('Calculado automáticamente desde estaciones');
    for (const [campo, etiqueta, idInput] of filas) {
      expect(texto(`resultado-${campo}`)).toBe(`${etiqueta}${props.calculados[campo]}`);
      expect(testRuntime.queryByTestId(idInput)).toBeNull();
    }
    const verificarControlesVisibles = () => {
      for (const id of ['chip-trampa-MECANICA', 'chip-especie-R_RATTUS', 'input-captura-R_RATTUS']) {
        expect(testRuntime.queryByTestId(id)).not.toBeNull();
      }
    };
    verificarControlesVisibles();

    // D2a-6: los totales se ven calculados (solo lectura) y se corrigen a propósito con «Corregir».
    expect(texto('btn-ajustar-resultados-drt')).toBe('Corregir');
    expect(testRuntime.getByTestId('btn-ajustar-resultados-drt').props.accessibilityLabel).toBe('Corregir los totales calculados');
    tocar('btn-ajustar-resultados-drt');
    expect(testRuntime.queryByTestId('resumen-resultados-drt')).toBeNull();
    expect(texto('btn-ocultar-ajuste-resultados-drt')).toBe('Terminar de corregir');
    for (const [campo, , idInput] of filas) {
      expect(testRuntime.getByTestId(idInput).props.value).toBe(String(props.calculados[campo]));
    }
    verificarControlesVisibles();

    tocar('btn-ocultar-ajuste-resultados-drt');
    expect(testRuntime.queryByTestId('resumen-resultados-drt')).not.toBeNull();
    expect(testRuntime.queryByTestId('input-cebos-instalados')).toBeNull();
  });

  it('abre el ajuste al cargar un total editado a mano', () => {
    testRuntime.render(PasoResultadosDrt, { ...crearProps(), manuales: ['cebosInstalados'] });

    expect(testRuntime.getByTestId('input-cebos-instalados').props.value).toBe('7');
    expect(texto('origen-cebosInstalados')).toBe('Editado a mano');
    expect(testRuntime.queryByTestId('resumen-resultados-drt')).toBeNull();
    expect(testRuntime.queryByTestId('btn-ocultar-ajuste-resultados-drt')).toBeNull();
  });

  it('abre el ajuste cuando un total tiene un error', () => {
    testRuntime.render(PasoResultadosDrt, {
      ...crearProps(),
      errorDe: (campo) => (campo === 'trampasActivadas' ? 'Revisa el total de trampas activadas.' : null),
    });

    expect(texto('resultado-trampasActivadas')).toContain('Revisa el total de trampas activadas.');
    expect(testRuntime.queryByTestId('btn-ocultar-ajuste-resultados-drt')).toBeNull();
  });

  it('muestra el resumen sin botón de ajuste si el acta está bloqueada', () => {
    testRuntime.render(PasoResultadosDrt, { ...crearProps(), bloqueada: true });

    expect(testRuntime.queryByTestId('resumen-resultados-drt')).not.toBeNull();
    expect(testRuntime.queryByTestId('btn-ajustar-resultados-drt')).toBeNull();
  });

  it('distingue el total automático, el ajuste manual y la restauración de una fila', () => {
    const props = crearProps();
    const { calculados, onEditar, onVolverAlCalculo } = props;
    const campo = () => testRuntime.getByTestId('input-cebos-instalados');
    const origen = () => testRuntime.getByTestId('origen-cebosInstalados');
    const idRestaurar = 'volver-calculo-cebosInstalados';
    const textoFila = (campo: string) => texto(`resultado-${campo}`);

    let actualizarProps!: (next: PasoResultadosDrtProps) => void;
    function Host() {
      const [actual, setActual] = testRuntime.reactMock.useState<PasoResultadosDrtProps>(props);
      actualizarProps = setActual;
      return testRuntime.reactMock.createElement(PasoResultadosDrt, actual as unknown as Record<string, unknown>);
    }

    testRuntime.render(Host);
    tocar('btn-ajustar-resultados-drt');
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
