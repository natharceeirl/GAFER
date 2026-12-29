import { describe, it, expect, afterEach, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'View' }));

import type { ValorCampoPersonalizado } from '@gafer/contracts';
import { CamposPersonalizadosPaso } from './CamposPersonalizadosPaso';
import { OpcionesUnicas } from './OpcionesUnicas';
import { ZonasHallazgos } from './ZonasHallazgos';

const campo = (extra: Partial<ValorCampoPersonalizado>): ValorCampoPersonalizado => ({
  campoId: 'c1',
  bloque: 'DIAGNOSTICO',
  etiqueta: 'Temperatura de cámara',
  tipo: 'NUMERO',
  requerido: true,
  valor: null,
  ...extra,
});
const presionar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
const escribir = (id: string, t: string) => (testRuntime.getByTestId(id).props.onChangeText as (t: string) => void)(t);

describe('CamposPersonalizadosPaso (§4.5)', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
  });

  it('sin campos no dibuja nada', () => {
    testRuntime.render(CamposPersonalizadosPaso, { campos: [], onCambio: vi.fn(), errorCampo: () => undefined });
    expect(testRuntime.queryByTestId('campos-personalizados')).toBeNull();
  });

  it('número, texto, sí/no y lista, con obligatorio marcado y error visible', () => {
    const onCambio = vi.fn();
    testRuntime.render(CamposPersonalizadosPaso, {
      campos: [
        campo({}),
        campo({ campoId: 'c2', tipo: 'TEXTO', etiqueta: 'Nota', requerido: false }),
        campo({ campoId: 'c3', tipo: 'SI_NO', etiqueta: 'Se ventiló' }),
        campo({ campoId: 'c4', tipo: 'LISTA', etiqueta: 'Turno', opciones: ['Mañana', 'Tarde'], valor: 'Tarde' }),
      ],
      onCambio,
      errorCampo: (clave: string) => (clave === 'personalizado.c1' ? 'Este dato es obligatorio.' : undefined),
    });
    expect(testRuntime.getTextContent()).toContain('Temperatura de cámara (*)');
    expect(testRuntime.getTextContent()).toContain('Este dato es obligatorio.');
    escribir('campo-personalizado-c1', '4.5');
    expect(onCambio).toHaveBeenLastCalledWith('c1', 4.5);
    escribir('campo-personalizado-c1', '');
    expect(onCambio).toHaveBeenLastCalledWith('c1', null);
    escribir('campo-personalizado-c2', 'Libre');
    expect(onCambio).toHaveBeenLastCalledWith('c2', 'Libre');
    presionar('campo-personalizado-c3-No');
    expect(onCambio).toHaveBeenLastCalledWith('c3', false);
    expect(testRuntime.getByTestId('campo-personalizado-c4-Tarde').props.accessibilityState).toMatchObject({ selected: true });
    presionar('campo-personalizado-c4-Mañana');
    expect(onCambio).toHaveBeenLastCalledWith('c4', 'Mañana');
  });
});

describe('OpcionesUnicas', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
  });

  it('ofrece las opciones del catálogo y conserva el valor elegido aunque ya no esté', () => {
    const onCambio = vi.fn();
    testRuntime.render(OpcionesUnicas, {
      etiqueta: 'Nivel de infestación',
      prefijo: 'nivel-infestacion',
      opciones: ['Nulo', 'Severo'],
      valor: 'Bajo',
      onCambio,
    });
    expect(testRuntime.queryByTestId('nivel-infestacion-Severo')).not.toBeNull();
    expect(testRuntime.getByTestId('nivel-infestacion-Bajo').props.accessibilityState).toMatchObject({ selected: true });
    presionar('nivel-infestacion-Severo');
    expect(onCambio).toHaveBeenLastCalledWith('Severo');
  });

  it('una opción opcional se desmarca al tocarla de nuevo', () => {
    const onCambio = vi.fn();
    testRuntime.render(OpcionesUnicas, { etiqueta: 'Tipo', prefijo: 'tipo', opciones: ['Roedores'], valor: 'Roedores', onCambio, opcional: true });
    presionar('tipo-Roedores');
    expect(onCambio).toHaveBeenLastCalledWith('');
  });
});

describe('ZonasHallazgos (§4.12)', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
  });

  it('pide la zona de cada hallazgo marcado', () => {
    const onCambio = vi.fn();
    testRuntime.render(ZonasHallazgos, {
      hallazgos: ['Excretas frescas'],
      zonas: [{ hallazgo: 'Excretas frescas', zona: 'Almacén' }],
      onCambio,
    });
    expect(testRuntime.getByTestId('zona-hallazgo-0').props.value).toBe('Almacén');
    escribir('zona-hallazgo-0', 'Cocina');
    expect(onCambio).toHaveBeenLastCalledWith('Excretas frescas', 'Cocina');
  });

  it('sin hallazgos marcados no se muestra', () => {
    testRuntime.render(ZonasHallazgos, { hallazgos: [], zonas: [], onCambio: vi.fn() });
    expect(testRuntime.queryByTestId('zonas-hallazgos')).toBeNull();
  });
});
