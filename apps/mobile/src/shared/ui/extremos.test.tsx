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
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));

import { AlertBanner } from './AlertBanner';
import { Button } from './Button';
import { SeccionPlegable } from './SeccionPlegable';
import { StatusBadge } from './StatusBadge';
import { BarraPasos } from '../../features/operaciones/ui/pasos/BarraPasos';
import { textoEstadoPaso } from '../../features/operaciones/ui/pasos/tipos';
import { textoLeyendaEstaciones } from '../../features/operaciones/ui/drt/estaciones-ui';

const LARGO = 'W'.repeat(180);

describe('componentes compartidos con datos extremos', () => {
  afterEach(() => testRuntime.unmount());

  it('Button recorta un título larguísimo a una línea en vez de desbordar', () => {
    testRuntime.render(Button, { titulo: LARGO, onPress: vi.fn(), testID: 'b' });
    const texto = testRuntime.findAll((n) => n.type === 'Text')[0];
    expect(texto.props.numberOfLines).toBe(1);
  });

  it('AlertBanner permite que un mensaje sin espacios se encoja también sin botón de cerrar', () => {
    testRuntime.render(AlertBanner, { mensaje: LARGO });
    const texto = testRuntime.findAll((n) => n.type === 'Text')[0];
    const estilos = ([] as Record<string, unknown>[]).concat(texto.props.style as never).flat();
    expect(estilos.some((e) => e && e.flexShrink === 1)).toBe(true);
  });

  it('SeccionPlegable trunca título y resumen y topa el contador de faltantes en 99+', () => {
    testRuntime.render(SeccionPlegable, {
      titulo: LARGO,
      abierta: false,
      onAlternar: vi.fn(),
      pendientes: 5000,
      resumen: LARGO,
      testID: 's',
    });
    const t = testRuntime.getTextContent();
    expect(t).toContain('Faltan 99+');
    expect(t).not.toContain('5000');
    for (const n of testRuntime.findAll((x) => x.type === 'Text' && testRuntime.getTextContent(x).includes('WWWW'))) {
      expect(n.props.numberOfLines).toBeGreaterThan(0);
    }
  });

  it('SeccionPlegable con pendientes negativos o NaN se muestra como completa, sin "NaN"', () => {
    testRuntime.render(SeccionPlegable, { titulo: 'x', abierta: true, onAlternar: vi.fn(), pendientes: -3 });
    expect(testRuntime.getIconNames()).toContain('Check');
    testRuntime.render(SeccionPlegable, { titulo: 'x', abierta: true, onAlternar: vi.fn(), pendientes: NaN });
    expect(testRuntime.getTextContent()).not.toContain('NaN');
  });

  it('StatusBadge largo queda en una línea', () => {
    testRuntime.render(StatusBadge, { tono: 'ok', texto: LARGO });
    expect(testRuntime.findAll((n) => n.type === 'Text')[0].props.numberOfLines).toBe(1);
  });

  it('BarraPasos topa los faltantes en 99+ en la tira, la etiqueta accesible y el botón Revisar', () => {
    testRuntime.render(BarraPasos, {
      pasoActual: 3,
      totalPasos: 3,
      onAnterior: vi.fn(),
      onSiguiente: vi.fn(),
      onFinalizar: vi.fn(),
      onGuardarBorrador: vi.fn(),
      totalFaltantes: 12345,
      tituloFinalizar: LARGO,
      mensajeGuardado: LARGO,
      onIrAlSiguienteFaltante: vi.fn(),
    });
    const t = testRuntime.getTextContent();
    expect(t).toContain('Faltan 99+ datos por completar');
    expect(t).toContain('Revisar (99+)');
    expect(t).not.toContain('12345');
    expect(testRuntime.getByTestId('tira-faltantes').props.accessibilityLabel).toContain('99+');
  });

  it('BarraPasos con 1 faltante usa el singular y con 0 muestra el título de finalizar', () => {
    const base = {
      pasoActual: 2,
      totalPasos: 2,
      onAnterior: vi.fn(),
      onSiguiente: vi.fn(),
      onFinalizar: vi.fn(),
      onGuardarBorrador: vi.fn(),
      onIrAlSiguienteFaltante: vi.fn(),
    };
    testRuntime.render(BarraPasos, { ...base, totalFaltantes: 1 });
    expect(testRuntime.getTextContent()).toContain('Falta 1 dato por completar');
    testRuntime.render(BarraPasos, { ...base, totalFaltantes: 0 });
    expect(testRuntime.getTextContent()).toContain('Finalizar'); // celular: título abreviado para caber en la fila
    expect(testRuntime.queryByTestId('tira-faltantes')).toBeNull();
  });

  it('textoEstadoPaso y la leyenda de estaciones: singular, plural, cero y 60 estaciones', () => {
    expect(textoEstadoPaso('faltan', 1)).toBe('Falta 1 dato');
    expect(textoEstadoPaso('faltan', 250)).toBe('Faltan 99+ datos');
    const r = { total: 60, intactas: 1, conConsumo: 0, sinAcceso: 0, extraviadas: 2, incompletas: 1 };
    expect(textoLeyendaEstaciones(r)).toBe('60 estaciones · 1 intacta · 2 extraviadas · 1 incompleta');
    expect(textoLeyendaEstaciones({ ...r, total: 1, intactas: 0, extraviadas: 0, incompletas: 0 })).toBe('1 estación');
    expect(textoLeyendaEstaciones({ ...r, total: 0, intactas: 0, extraviadas: 0, incompletas: 0 })).toBe('0 estaciones');
  });
});
