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

import { DialogoHost, mostrarDialogo, useDialogoConfirmacion } from './DialogoConfirmacion';

describe('DialogoConfirmacion (modal con estilo GAFER)', () => {
  beforeEach(() => {
    rnTools.alertMock.mockClear();
    useDialogoConfirmacion.getState().cerrar();
  });

  afterEach(() => {
    testRuntime.unmount();
  });

  it('muestra título, mensaje y botones cuando DialogoHost está montado sin usar Alert.alert', () => {
    const onConfirmar = vi.fn();
    const onCancelar = vi.fn();
    testRuntime.render(DialogoHost, {});
    expect(testRuntime.queryByTestId('dialogo-confirmacion')).toBeNull();

    mostrarDialogo('Descartar borrador', 'Se borrarán los datos no enviados.', [
      { text: 'Cancelar', style: 'cancel', onPress: onCancelar },
      { text: 'Descartar', style: 'destructive', onPress: onConfirmar },
    ]);

    expect(rnTools.alertMock).not.toHaveBeenCalled();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('dialogo-titulo'))).toBe('Descartar borrador');
    expect(testRuntime.getTextContent(testRuntime.getByTestId('dialogo-mensaje'))).toBe(
      'Se borrarán los datos no enviados.',
    );

    const confirmar = testRuntime.getByTestId('dialogo-boton-1');
    expect(testRuntime.getTextContent(confirmar)).toBe('Descartar');
    (confirmar.props.onPress as () => void)();

    expect(onConfirmar).toHaveBeenCalledTimes(1);
    expect(onCancelar).not.toHaveBeenCalled();
    expect(testRuntime.queryByTestId('dialogo-confirmacion')).toBeNull();
  });

  it('permite cancelar ejecutando el callback cancel y cerrando el diálogo', () => {
    const onCancelar = vi.fn();
    testRuntime.render(DialogoHost, {});

    mostrarDialogo('¿Eliminar foto?', 'Se quita del servicio.', [
      { text: 'Cancelar', style: 'cancel', onPress: onCancelar },
      { text: 'Eliminar', style: 'destructive' },
    ]);

    const cancelar = testRuntime.getByTestId('dialogo-boton-0');
    (cancelar.props.onPress as () => void)();

    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(testRuntime.queryByTestId('dialogo-confirmacion')).toBeNull();
  });

  it('delega en Alert.alert si DialogoHost no está montado (compatibilidad con tests aislados)', () => {
    const botones = [{ text: 'Cancelar', style: 'cancel' as const }, { text: 'OK' }];
    mostrarDialogo('Prueba', 'Mensaje', botones);
    expect(rnTools.alertMock).toHaveBeenCalledWith('Prueba', 'Mensaje', botones);
  });
});
