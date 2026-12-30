import { afterEach, describe, expect, it, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('zustand', () => testRuntime.createZustandMock());
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));

import { DetalleServicioPaso } from './DetalleServicio';
import { detalleServicioDe, type DetalleServicio } from '../../model/detalle-servicio';

type Estilo = Record<string, unknown>;

function aplanar(estilo: unknown): Estilo {
  if (Array.isArray(estilo)) return Object.assign({}, ...estilo.map(aplanar)) as Estilo;
  return (estilo as Estilo) || {};
}

const estiloDe = (testID: string) => aplanar(testRuntime.getByTestId(testID).props.style);
const ocupaTodoElAncho = (e: Estilo) => e.width === '100%';
/** Crece con la fila y se achica hasta el ancho disponible: lado a lado en tableta, uno bajo otro en celular. */
const seAdaptaAlAncho = (e: Estilo) => e.flexGrow === 1 && e.flexShrink === 1 && Number(e.flexBasis) >= 300;

describe('DetalleServicioPaso: trampas de luz y estaciones de insectos', () => {
  afterEach(() => testRuntime.unmount());

  const montar = (cambios: object = {}) =>
    testRuntime.render(DetalleServicioPaso, {
      tipoServicio: 'DSS',
      detalle: { ...detalleServicioDe('DSS', undefined), ...cambios } as DetalleServicio,
      onCambio: vi.fn(),
      errorCampo: () => null,
    });

  it('el botón ocupa todo el ancho y crece en alto si el texto es grande', () => {
    montar();
    const boton = estiloDe('detalle-toggle-dispositivos');
    expect(ocupaTodoElAncho(boton)).toBe(true);
    expect(boton.height).toBeUndefined();
    expect(Number(boton.minHeight)).toBeGreaterThanOrEqual(48);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('detalle-toggle-dispositivos'))).toContain(
      'Trampas de luz y estaciones de insectos (opcional)',
    );
  });

  it('las dos listas tienen ancho propio al abrirlas', () => {
    montar();
    (testRuntime.getByTestId('detalle-toggle-dispositivos').props.onPress as () => void)();
    expect(ocupaTodoElAncho(estiloDe('detalle-dispositivos'))).toBe(true);
    expect(seAdaptaAlAncho(estiloDe('detalle-trampasLuz'))).toBe(true);
    expect(seAdaptaAlAncho(estiloDe('detalle-estacionesInsectos'))).toBe(true);
    expect(testRuntime.queryByTestId('detalle-trampasLuz-agregar')).not.toBeNull();
  });
});
