import { describe, it, expect, afterEach, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));

import { BarraPasos, type BarraPasosProps } from './BarraPasos';

const base = (extra: Partial<BarraPasosProps> = {}): BarraPasosProps => ({
  pasoActual: 3,
  totalPasos: 10,
  onAnterior: vi.fn(),
  onSiguiente: vi.fn(),
  onFinalizar: vi.fn(),
  onGuardarBorrador: vi.fn(),
  ...extra,
});
const texto = (id: string) => testRuntime.getTextContent(testRuntime.getByTestId(id));
const estilos = (id: string) => [testRuntime.getByTestId(id).props.style].flat(5).filter(Boolean) as Record<string, unknown>[];

describe('BarraPasos en celular: una sola fila de 56 dp', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
  });

  it('Anterior, Guardar y Siguiente comparten una fila de 56 dp y ya no repite "Paso X de N"', () => {
    rnTools.setWindowDimensions(411, 914);
    const p = base();
    testRuntime.render(BarraPasos, p);
    const fila = testRuntime.getByTestId('barra-pasos-una-fila');
    expect((fila.props.style as { height: number }).height).toBe(56);
    expect(testRuntime.queryByTestId('boton-paso-anterior')).not.toBeNull();
    expect(texto('boton-paso-anterior')).toContain('Anterior');
    expect(texto('boton-guardar-borrador')).toBe('Guardar');
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-guardar-borrador'))).toEqual(['Save']);
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-paso-anterior'))).toEqual(['ChevronLeft']);
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-paso-siguiente'))).toEqual(['ChevronRight']);
    expect(texto('boton-paso-siguiente')).toContain('Siguiente');
    expect(testRuntime.getTextContent()).not.toMatch(/Paso 3 de 10/);
    expect(testRuntime.getByTestId('boton-guardar-borrador').props.accessibilityLabel).toBe('Guardar borrador en el teléfono');
    (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => void)();
    expect(p.onGuardarBorrador).toHaveBeenCalledTimes(1);
  });

  it('en el primer paso reserva el lugar de Anterior (Guardar y Siguiente no se mueven)', () => {
    rnTools.setWindowDimensions(411, 914);
    testRuntime.render(BarraPasos, base({ pasoActual: 1 }));
    expect(testRuntime.queryByTestId('boton-paso-anterior')).toBeNull();
    const fila = testRuntime.getByTestId('barra-pasos-una-fila');
    expect(fila.children).toHaveLength(3);
    const reserva = fila.children[0] as unknown as { props: { style: { flex: number } } };
    expect(reserva.props.style.flex).toBe(1);
  });

  it('en el último paso Finalizar se distingue (verde, o naranja con faltantes) y el guardado muestra su texto', () => {
    rnTools.setWindowDimensions(411, 914);
    testRuntime.render(BarraPasos, base({ pasoActual: 10 }));
    expect(testRuntime.queryByTestId('boton-paso-siguiente')).toBeNull();
    expect(texto('boton-cerrar-inspeccion')).toBe('Finalizar');
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-cerrar-inspeccion'))).toEqual(['Check']); // abreviado: el completo se cortaba en la fila de 3 botones
    expect(testRuntime.getByTestId('boton-cerrar-inspeccion').props.accessibilityLabel).toBe('Finalizar servicio');
    expect(estilos('boton-cerrar-inspeccion').some((e) => e.backgroundColor !== undefined)).toBe(true);
    testRuntime.unmount();
    testRuntime.render(BarraPasos, base({ pasoActual: 10, totalFaltantes: 4, guardandoBorrador: true }));
    expect(texto('boton-cerrar-inspeccion')).toContain('Revisar (4)');
    expect(texto('boton-guardar-borrador')).toBe('Guardando…');
    expect(testRuntime.getByTestId('boton-guardar-borrador').props.disabled).toBe(true);
  });

  it('el mensaje de guardado es un aviso flotante sobre la barra, no una fila fija', () => {
    rnTools.setWindowDimensions(411, 914);
    testRuntime.render(BarraPasos, base({ mensajeGuardado: 'Borrador guardado · 10:20' }));
    expect(texto('confirmacion-borrador-guardado')).toContain('Borrador guardado');
    const fila = testRuntime.getByTestId('barra-pasos-una-fila');
    expect((fila.props.style as { height: number }).height).toBe(56);
    const contenedor = testRuntime.findAll((n) => n.children.some((c) => typeof c !== 'string' && c.props.testID === 'confirmacion-borrador-guardado'))[0];
    expect(contenedor.props.pointerEvents).toBe('none');
    expect((contenedor.props.style as { position: string }).position).toBe('absolute');
  });

  it('tablet conserva las dos filas (borrador arriba, navegación abajo)', () => {
    rnTools.setWindowDimensions(1024, 1366);
    testRuntime.render(BarraPasos, base());
    expect(testRuntime.queryByTestId('barra-pasos-una-fila')).toBeNull();
    expect(texto('boton-guardar-borrador')).toBe('Guardar borrador');
    expect(testRuntime.queryByTestId('boton-paso-anterior')).not.toBeNull();
    expect(testRuntime.queryByTestId('boton-paso-siguiente')).not.toBeNull();
  });
});
