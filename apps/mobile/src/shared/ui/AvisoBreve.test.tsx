import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../test-utils/rn-test-harness');
  return {
    testRuntime: createReactTestRuntime(),
    rnTools: createReactNativeMock(),
  };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('zustand', () => testRuntime.createZustandMock());
vi.mock('react-native', () => rnTools.rnMock);

import { AvisoBreveHost, avisar, useAvisoBreve, DURACION_AVISO_MS } from './AvisoBreve';

describe('AvisoBreve (aviso breve común de la app, 0.6)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useAvisoBreve.getState().cerrar();
  });
  afterEach(() => {
    testRuntime.unmount();
    vi.useRealTimers();
  });

  it('muestra el mensaje sin bloquear la pantalla y desaparece solo', () => {
    testRuntime.render(AvisoBreveHost, {});
    expect(testRuntime.queryByTestId('aviso-breve')).toBeNull();

    avisar('Foto guardada');
    const aviso = testRuntime.getByTestId('aviso-breve');
    expect(testRuntime.getTextContent(aviso)).toContain('Foto guardada');
    expect(aviso.props.accessibilityLiveRegion).toBe('polite');
    expect(aviso.props.pointerEvents).toBe('box-none');
    expect(rnTools.alertMock).not.toHaveBeenCalled();

    vi.advanceTimersByTime(DURACION_AVISO_MS);
    expect(testRuntime.queryByTestId('aviso-breve')).toBeNull();
  });

  it('un error se distingue y se puede cerrar con un toque de 44 px', () => {
    testRuntime.render(AvisoBreveHost, {});
    avisar('No se pudo guardar', { tipo: 'error' });
    expect(useAvisoBreve.getState().aviso?.tipo).toBe('error');
    const cerrar = testRuntime.getByTestId('aviso-breve-cerrar');
    expect(cerrar.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ minHeight: 44, minWidth: 44 })]));
    (cerrar.props.onPress as () => void)();
    expect(testRuntime.queryByTestId('aviso-breve')).toBeNull();
  });

  it('puede ofrecer una acción (p. ej. «Tomar otra») que se ejecuta y cierra el aviso', () => {
    const accion = vi.fn();
    testRuntime.render(AvisoBreveHost, {});
    avisar('Foto guardada', { accion: { texto: 'Tomar otra', onPress: accion } });
    const boton = testRuntime.getByTestId('aviso-breve-accion');
    expect(testRuntime.getTextContent(boton)).toBe('Tomar otra');
    (boton.props.onPress as () => void)();
    expect(accion).toHaveBeenCalledTimes(1);
    expect(testRuntime.queryByTestId('aviso-breve')).toBeNull();
  });

  it('un aviso nuevo reemplaza al anterior y reinicia su tiempo', () => {
    testRuntime.render(AvisoBreveHost, {});
    avisar('Primero');
    vi.advanceTimersByTime(DURACION_AVISO_MS - 100);
    avisar('Segundo');
    vi.advanceTimersByTime(200);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('aviso-breve'))).toContain('Segundo');
  });
});
