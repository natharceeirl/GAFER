import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushMicrotasks } from '../../../test-utils/rn-test-harness';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));

import { FIRMA_PNG_PRUEBA } from '../../../test-utils/firmas';
import {
  PreferenciasTecnicoRepository,
  type PreferenciasTecnico,
} from '../../operaciones/model/preferencias-tecnico.repository';
import { PerfilTecnicoModal } from './PerfilTecnicoModal';

const TECNICO_ID = '33333333-3333-4000-8000-000000000001';

async function abrirPerfil(preferencias: PreferenciasTecnico = {}) {
  const repo = new PreferenciasTecnicoRepository();
  const obtener = vi.spyOn(repo, 'obtener').mockResolvedValue(preferencias);
  const guardar = vi.spyOn(repo, 'guardar').mockResolvedValue(undefined);
  const guardarFirma = vi.spyOn(repo, 'guardarFirmaHabitual').mockResolvedValue(undefined);
  const eliminarFirma = vi.spyOn(repo, 'eliminarFirmaHabitual').mockResolvedValue(undefined);
  testRuntime.render(PerfilTecnicoModal, {
    visible: true,
    tecnicoId: TECNICO_ID,
    nombreCompleto: 'Ana Pérez',
    onCerrar: vi.fn(),
    preferenciasRepo: repo,
  });
  await flushMicrotasks();
  return { obtener, guardar, guardarFirma, eliminarFirma };
}

function escribir(testID: string, texto: string) {
  (testRuntime.getByTestId(testID).props.onChangeText as (valor: string) => void)(texto);
}

function pulsar(testID: string) {
  return (testRuntime.getByTestId(testID).props.onPress as () => void | Promise<void>)();
}

describe('PerfilTecnicoModal', () => {
  beforeEach(() => rnTools.reset());
  afterEach(() => testRuntime.unmount());

  it('carga el DNI, el cargo y la firma habitual del técnico', async () => {
    const { obtener } = await abrirPerfil({ dni: '12345678', cargo: 'Técnica', firmaDataUri: FIRMA_PNG_PRUEBA });

    expect(obtener).toHaveBeenCalledWith(TECNICO_ID);
    expect(testRuntime.getTextContent()).toContain('Ana Pérez');
    expect(testRuntime.getByTestId('perfil-input-dni').props.value).toBe('12345678');
    expect(testRuntime.getByTestId('perfil-input-cargo').props.value).toBe('Técnica');
    expect(testRuntime.getByTestId('perfil-vista-previa-firma').props.source).toEqual({ uri: FIRMA_PNG_PRUEBA });
    expect(testRuntime.getByTestId('perfil-btn-firma').props.accessibilityLabel).toBe('Cambiar firma');
  });

  it('rechaza el DNI corto o con letras y guarda el DNI válido y el cargo', async () => {
    const { guardar } = await abrirPerfil();
    escribir('perfil-input-dni', '1234567');
    await pulsar('perfil-btn-guardar');
    expect(testRuntime.getTextContent(testRuntime.getByTestId('perfil-error-dni'))).toContain('8 dígitos');
    expect(guardar).not.toHaveBeenCalled();

    escribir('perfil-input-dni', '1234567A');
    await pulsar('perfil-btn-guardar');
    expect(guardar).not.toHaveBeenCalled();

    escribir('perfil-input-dni', '01234567');
    escribir('perfil-input-cargo', 'Técnica de campo');
    await pulsar('perfil-btn-guardar');

    expect(guardar).toHaveBeenCalledTimes(1);
    expect(guardar).toHaveBeenCalledWith(TECNICO_ID, { dni: '01234567', cargo: 'Técnica de campo' });
    expect(testRuntime.queryByTestId('perfil-error-dni')).toBeNull();
    expect(testRuntime.getTextContent()).toContain('Datos guardados.');
  });

  it('quita la firma habitual después de confirmar y conserva el DNI y el cargo en pantalla', async () => {
    const { eliminarFirma } = await abrirPerfil({ dni: '12345678', cargo: 'Técnica', firmaDataUri: FIRMA_PNG_PRUEBA });
    pulsar('perfil-btn-quitar-firma');
    expect(eliminarFirma).not.toHaveBeenCalled();
    expect(testRuntime.queryByTestId('perfil-vista-previa-firma')).not.toBeNull();

    const [, , acciones] = rnTools.alertMock.mock.calls[0];
    const confirmar = acciones?.find((accion) => accion.text === 'Quitar firma')?.onPress;
    expect(confirmar).toBeDefined();
    await confirmar?.();

    expect(eliminarFirma).toHaveBeenCalledTimes(1);
    expect(eliminarFirma).toHaveBeenCalledWith(TECNICO_ID);
    expect(testRuntime.queryByTestId('perfil-vista-previa-firma')).toBeNull();
    expect(testRuntime.getByTestId('perfil-btn-firma').props.accessibilityLabel).toBe('Registrar firma habitual');
    expect(testRuntime.getByTestId('perfil-input-dni').props.value).toBe('12345678');
    expect(testRuntime.getByTestId('perfil-input-cargo').props.value).toBe('Técnica');
  });

  it('registra una firma desde el lienzo, actualiza la vista previa y cierra la captura', async () => {
    const { guardarFirma } = await abrirPerfil();
    pulsar('perfil-btn-firma');

    const { props } = testRuntime.getByTestId('lienzo-firma');
    (props.onPanResponderGrant as (evento: unknown) => void)({ nativeEvent: { locationX: 15, locationY: 60 } });
    (props.onPanResponderMove as (evento: unknown) => void)({ nativeEvent: { locationX: 145, locationY: 90 } });
    (props.onPanResponderRelease as () => void)();
    await pulsar('boton-confirmar-firma');

    expect(guardarFirma).toHaveBeenCalledTimes(1);
    expect(guardarFirma).toHaveBeenCalledWith(TECNICO_ID, expect.stringMatching(/^data:image\/png;base64,/));
    const [, uri] = guardarFirma.mock.calls[0];
    expect(testRuntime.getByTestId('perfil-vista-previa-firma').props.source).toEqual({ uri });
    expect(testRuntime.queryByTestId('modal-firma-pad')).toBeNull();
  });
});
