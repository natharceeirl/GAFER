import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OperacionSyncSchema } from '@gafer/contracts';
import { flushMicrotasks, AlertButtonLike } from '../../../test-utils/rn-test-harness';
import { abrirListaPasos, irAlPaso, pasoAnterior, siguientePaso } from '../../../test-utils/pasos';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import(
    '../../../test-utils/rn-test-harness'
  );
  return {
    testRuntime: createReactTestRuntime(),
    rnTools: createReactNativeMock(),
  };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('zustand', () => testRuntime.createZustandMock());
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));
vi.mock('expo-status-bar', () => ({
  StatusBar: (props: Record<string, unknown>) => ({ type: 'StatusBar', props }),
}));
vi.mock('../../../shared/ui/selector-sistema', () => ({
  abrirSelectorSistema: (_modo: string, _inicial: Date, onElegir: (d: Date) => void) => {
    onElegir(new Date(2027, 5, 15));
    return true;
  },
}));

import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { TOKENS } from '../../../shared/theme/tokens';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { CapturadorFotosPort } from '../model/captura-fotos';
import { BorradorRepository } from '../model/borrador-repository';
import { useBorradorStore } from '../model/use-borrador-store';
import { esFirmaDataUriValida } from '../model/firma-svg';
import {
  INSUMOS_CATALOGO_SEMILLA,
  EQUIPOS_CATALOGO_SEMILLA,
  ConfigServicioBorrador,
} from '../model/formulario-campo';
import { crearFormularioCampo } from '../model/formulario-campo';
import { FormularioCampoScreen } from './FormularioCampoScreen';

const TECNICO_UUID = '33333333-3333-4000-8000-000000000001';
const SERVICIO_UUID = 'd1111111-1111-4000-8000-000000000001';

async function prepararBorrador(opciones?: {
  servicioId?: string;
  servicioTipo?: string;
  configServicio?: ConfigServicioBorrador;
  numeroOrden?: string;
}) {
  await useBorradorStore.getState().iniciarBorrador(opciones?.servicioId ?? SERVICIO_UUID, {
    usuarioId: TECNICO_UUID,
    clienteRazonSocial: 'ALICORP S.A.A.',
    sedeNombre: 'PLANTA_CALLAO',
    numeroOrden: opciones?.numeroOrden ?? 'ORD-2026-001',
    servicioTipo: opciones?.servicioTipo ?? 'DESINSECTACION Y DESRATIZACION',
    configServicio: opciones?.configServicio,
  });
}

function llenarBloquesMinimosSinCertificado(insumoId: string) {
  // Paso 3: Insumos y dosis. El insumo autorizado llega sin marcar.
  irAlPaso(testRuntime, 3);
  (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoId}`).props.onPress as () => void)();
  (testRuntime.getByTestId(`input-lote-${insumoId}`).props.onChangeText as (t: string) => void)(
    'L-2026-99',
  );
  (testRuntime.getByTestId(`input-vencimiento-${insumoId}-abrir`).props.onPress as () => void)();
  (testRuntime.getByTestId(`input-cantidad-${insumoId}`).props.onChangeText as (t: string) => void)(
    '15',
  );
  (testRuntime.getByTestId(`input-zonas-${insumoId}`).props.onChangeText as (t: string) => void)(
    'Perímetro y nave 1',
  );
  // Paso 5: Condiciones ambientales
  irAlPaso(testRuntime, 5);
  (testRuntime.getByTestId('input-temperatura').props.onChangeText as (t: string) => void)('22');
  (testRuntime.getByTestId('input-humedad').props.onChangeText as (t: string) => void)('65');
  (testRuntime.getByTestId('input-viento').props.onChangeText as (t: string) => void)('10');
  // Paso 6: Diagnóstico y hallazgos
  irAlPaso(testRuntime, 6);
  (testRuntime.getByTestId('estado-general-Bueno').props.onPress as () => void)();
  (testRuntime.getByTestId('nivel-infestacion-Bajo').props.onPress as () => void)();
  // Paso 8: Conformidad y firma (último paso sin certificado)
  irAlPaso(testRuntime, 8);
  (testRuntime.getByTestId('toggle-responsable-no-disponible').props.onPress as () => void)();
}

describe('FormularioCampoScreen (F1, F2, F3, F4, F5, F6, F7, F8)', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    rnTools.reset();
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useBorradorStore.setState({
      borrador: null,
      colaEnvioPendiente: false,
      errorPersistencia: null,
    });
    useAuthStore.setState({
      token: 'token-test',
      estado: 'AUTENTICADO',
      error: null,
      usuario: {
        id: TECNICO_UUID,
        dni: '12345678',
        nombres: 'Juan',
        apellidos: 'Perez',
        cargo: 'TECNICO_OPERADOR',
        usuario: 'JPEREZ',
      },
    });
  });

  afterEach(async () => {
    testRuntime.unmount();
    vi.useRealTimers();
    await cerrarBaseDeDatos();
  });

  it('precarga insumosAutorizados, dosisReferencial, equipos autorizados fuera de semilla y respeta requiereCertificado: false (F4, F5)', async () => {
    const equipoExterno = {
      id: 'e9999999-9999-4000-8000-000000000099',
      codigoInterno: 'EQ-ESP-999',
      nombre: 'Termonebulizador Industrial Pro',
      tipo: 'TERMONEBULIZACION',
    };

    await prepararBorrador({
      servicioTipo: 'DESINSECTACION Y DESRATIZACION',
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id, INSUMOS_CATALOGO_SEMILLA[0].id],
        dosisReferencial: {
          [INSUMOS_CATALOGO_SEMILLA[1].id]: '2 bloques (40 g) por punto crítico',
          [INSUMOS_CATALOGO_SEMILLA[0].id]: '15 ml por litro de agua',
        },
        equiposAutorizados: [equipoExterno, EQUIPOS_CATALOGO_SEMILLA[4].id],
      },
    });

    testRuntime.render(FormularioCampoScreen, {
      onVolver: vi.fn(),
      onAbrirPlanillaDrt: vi.fn(),
    });

    // Sin códigos internos ni términos técnicos en lo que ve el técnico.
    expect(testRuntime.getTextContent()).not.toMatch(/§|C1\d|SQLite|Durable/);
    expect(testRuntime.getTextContent()).toContain('Guardar borrador');
    // F4: servicio combinado DRT ofrece botón de planilla DRT en la lista de pasos
    abrirListaPasos(testRuntime);
    expect(testRuntime.queryByTestId('boton-abrir-planilla-drt')).not.toBeNull();
    // F5: requiereCertificado: false tiene 8 pasos (sin paso de Certificado)
    expect(testRuntime.queryByTestId('paso-fila-8')).not.toBeNull();
    expect(testRuntime.queryByTestId('paso-fila-9')).toBeNull();

    // F5: equipo autorizado fuera de la semilla renderizado y seleccionable en Paso 2
    (testRuntime.getByTestId('paso-fila-2').props.onPress as () => void)();
    expect(testRuntime.queryByTestId(`equipo-toggle-${equipoExterno.id}`)).not.toBeNull();
    const textoEquipos = testRuntime.getTextContent();
    expect(textoEquipos).toContain('Termonebulizador Industrial Pro');
    expect(textoEquipos).toContain('EQ-ESP-999');

    // F5: insumos y dosis referencial personalizada precargados en Paso 3
    irAlPaso(testRuntime, 3);
    const textoInsumos = testRuntime.getTextContent();
    expect(textoInsumos).toContain('DemoRaticida Bloque B');
    expect(textoInsumos).toContain('2 bloques (40 g) por punto crítico');
    expect(textoInsumos).toContain('DemoCiper 25 EC');
    expect(textoInsumos).toContain('15 ml por litro de agua');
    expect(testRuntime.queryByTestId('input-certificado-numero')).toBeNull();
  });

  it('captura firma táctil real en FirmaPadModal y genera un SVG Base64 válido en vez de mockFirmaTrace (F7)', async () => {
    await prepararBorrador({ configServicio: { requiereCertificado: false } });

    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 8);

    // Ingresar datos de contacto del cliente
    (testRuntime.getByTestId('input-firmante-nombre').props.onChangeText as (t: string) => void)(
      'Julio Valdivia',
    );
    (testRuntime.getByTestId('input-firmante-cargo').props.onChangeText as (t: string) => void)(
      'Jefe de Planta',
    );

    // Abrir modal de firma
    (testRuntime.getByTestId('boton-firmar-cliente').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('modal-firma-pad')).not.toBeNull();

    // Intentar confirmar sin trazo debe fallar y mantener modal abierto
    (testRuntime.getByTestId('boton-confirmar-firma').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('error-firma-pad')).not.toBeNull();
    expect(testRuntime.queryByTestId('modal-firma-pad')).not.toBeNull();

    // Dibujar un trazo real sobre el lienzo vía PanResponder
    const lienzo = testRuntime.getByTestId('lienzo-firma');
    (lienzo.props.onPanResponderGrant as (e: unknown) => void)({
      nativeEvent: { locationX: 20, locationY: 80 },
    });
    (lienzo.props.onPanResponderMove as (e: unknown) => void)({
      nativeEvent: { locationX: 110, locationY: 45 },
    });
    (lienzo.props.onPanResponderMove as (e: unknown) => void)({
      nativeEvent: { locationX: 210, locationY: 95 },
    });
    (lienzo.props.onPanResponderRelease as () => void)();

    // Confirmar firma
    (testRuntime.getByTestId('boton-confirmar-firma').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('modal-firma-pad')).toBeNull();

    // Persistir y verificar que la firma almacenada es SVG Base64 real
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    const firma = enDisco?.datosCampo?.firma;
    expect(firma).toBeTruthy();
    expect(firma).not.toContain('mockFirmaTrace');
    expect(esFirmaDataUriValida(firma)).toBe(true);

    // La firma se guarda como PNG real: es el formato que dibuja el PDF del informe.
    expect(firma!.startsWith('data:image/png;base64,iVBORw0KGgo')).toBe(true);
  });

  it('al intentar finalizar sin llenar datos salta al primer paso con faltantes y muestra su error arriba (GAF-117, GAF-119)', async () => {
    await prepararBorrador({
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id],
        equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
      },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    // Nada en rojo hasta intentar cerrar; la fecha y las horas se eligen en el paso 1.
    expect(testRuntime.queryByTestId('error-bloque-personal')).toBeNull();
    (testRuntime.getByTestId('selector-hora-inicio-ahora').props.onPress as () => void)();
    expect(testRuntime.getByTestId('selector-fecha-servicio-valor')).toBeDefined();

    // Ir al último paso y cerrar la inspección sin llenarla: salta al paso 3 (Insumos y dosis).
    irAlPaso(testRuntime, 8);
    (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
    await flushMicrotasks();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toBe(
      'Paso 3 de 8 · Insumos y dosis',
    );
    expect(testRuntime.queryByTestId('error-bloque-insumos')).not.toBeNull();
    expect(rnTools.alertMock).not.toHaveBeenCalled();
  });

  it('tras finalizarServicioCampo, el timer debounced (1.5s), Volver y BackHandler NO resucitan el borrador (F3)', async () => {
    await prepararBorrador({
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id],
        equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
      },
    });
    const onVolver = vi.fn();

    testRuntime.render(FormularioCampoScreen, { onVolver });
    llenarBloquesMinimosSinCertificado(INSUMOS_CATALOGO_SEMILLA[1].id);

    // Cerrar ANTES de que venza el timer debounced de 1.5s
    (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);

    const botones = rnTools.alertMock.mock.calls[0][2] as AlertButtonLike[];
    const botonConfirmar = botones.find((b) => b.text === 'Finalizar servicio');
    expect(botonConfirmar?.onPress).toBeDefined();

    await botonConfirmar!.onPress!();
    await flushMicrotasks();

    // Alert de éxito abierto, usuario aún no pulsa Aceptar
    expect(rnTools.alertMock).toHaveBeenCalledTimes(2);
    expect(rnTools.alertMock.mock.calls[1][0]).toBe('Servicio finalizado');
    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(
      await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID),
    ).toBeNull();

    // 1) Avanzar 4 segundos (más allá del debounce de 1.5s)
    await vi.advanceTimersByTimeAsync(4000);
    await flushMicrotasks();

    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(
      await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID),
    ).toBeNull();

    // 2) Pulsar botón Volver y botón atrás de hardware en Android
    await (testRuntime.getByTestId('cabecera-formulario-volver').props.onPress as () => Promise<void>)();
    rnTools.triggerHardwareBack();
    await flushMicrotasks();

    expect(onVolver).toHaveBeenCalledTimes(2);
    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(
      await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID),
    ).toBeNull();

    // Exactamente 1 operación válida en sync_outbox
    const outbox = new OutboxQueue();
    await outbox.inicializar();
    const pendientes = outbox.obtenerPendientes();
    expect(pendientes).toHaveLength(1);
    expect(OperacionSyncSchema.safeParse(pendientes[0].operacion).success).toBe(true);
  });

  it('handleVolver y BackHandler guardan en SQLite cambios recientes (<1.5s) antes de desmontar (F3)', async () => {
    await prepararBorrador({ configServicio: { requiereCertificado: false } });
    const onVolver = vi.fn();

    testRuntime.render(FormularioCampoScreen, { onVolver });
    irAlPaso(testRuntime, 6);

    // Editar observación sin esperar los 1500 ms del autoguardado
    (testRuntime.getByTestId('input-observaciones-libre').props.onChangeText as (t: string) => void)(
      'Cambio inmediato antes de salir',
    );

    // Pulsar botón atrás de hardware en Android
    rnTools.triggerHardwareBack();
    await flushMicrotasks(20);

    expect(onVolver).toHaveBeenCalledTimes(1);
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosCampo?.observacionesLibre).toBe('Cambio inmediato antes de salir');
  });

  it('impide cerrar si no existe usuario autenticado con UUID válido en vez de usar "tecnico-operador-local" (F6)', async () => {
    await prepararBorrador({
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id],
        equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
      },
    });
    useAuthStore.setState({ usuario: null });

    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    llenarBloquesMinimosSinCertificado(INSUMOS_CATALOGO_SEMILLA[1].id);

    (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();

    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    expect(rnTools.alertMock.mock.calls[0][0]).toBe('Inicie sesión de nuevo');

    const outbox = new OutboxQueue();
    await outbox.inicializar();
    expect(outbox.obtenerPendientes()).toHaveLength(0);
    expect(useBorradorStore.getState().borrador?.servicioId).toBe(SERVICIO_UUID);
  });

  it('muestra la barra de estado de envío bajo la cabecera y el botón final dice "Finalizar servicio" en el último paso', async () => {
    await prepararBorrador({ configServicio: { requiereCertificado: false } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    expect(testRuntime.queryByTestId('barra-sincronizacion')).not.toBeNull();
    const textoPaso1 = testRuntime.getTextContent();
    expect(textoPaso1).toContain('Guardar borrador');
    expect(textoPaso1).toContain('Siguiente');
    expect(textoPaso1).not.toMatch(/§|C15|SQLite|Durable/);

    irAlPaso(testRuntime, 8);
    expect(testRuntime.getTextContent()).toContain('Finalizar servicio');
  });

  it('el error de un bloque se limpia al editar un campo de ese bloque', async () => {
    await prepararBorrador({
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id],
        equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
      },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    irAlPaso(testRuntime, 8);
    (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
    await flushMicrotasks();
    // Salta al primer bloque incompleto (paso 3: insumos).
    expect(testRuntime.queryByTestId('error-bloque-insumos')).not.toBeNull();

    // Ir al paso 5 (condiciones): muestra su error y al editar temperatura se limpia solo ese bloque.
    irAlPaso(testRuntime, 5);
    expect(testRuntime.queryByTestId('error-bloque-condiciones')).not.toBeNull();
    (testRuntime.getByTestId('input-temperatura').props.onChangeText as (t: string) => void)('22');
    expect(testRuntime.queryByTestId('error-bloque-condiciones')).toBeNull();

    // Al volver al paso 3, el error de insumos sigue hasta editar insumos.
    irAlPaso(testRuntime, 3);
    expect(testRuntime.queryByTestId('error-bloque-insumos')).not.toBeNull();
    (testRuntime.getByTestId(`insumo-toggle-aplicado-${INSUMOS_CATALOGO_SEMILLA[1].id}`).props.onPress as () => void)();
    expect(testRuntime.queryByTestId('error-bloque-insumos')).toBeNull();
  });

  it('borrar la firma del cliente pide confirmación y solo la borra al confirmar', async () => {
    const base = crearFormularioCampo({
      cliente: { razonSocial: 'Cliente Demo' },
      sede: { nombre: 'Sede Demo' },
      servicio: { id: SERVICIO_UUID, tipo: 'Inspección', requiereCertificado: false },
      tecnicoNombre: 'Juan Perez',
      tecnicoId: TECNICO_UUID,
    });
    testRuntime.render(FormularioCampoScreen, {
      onVolver: vi.fn(),
      formularioInicial: {
        ...base,
        firmanteNombre: 'Julio Valdivia',
        firmanteCargo: 'Jefe de Planta',
        firma: 'data:image/png;base64,AAAA',
      },
    });
    irAlPaso(testRuntime, 8);

    (testRuntime.getByTestId('boton-borrar-firma').props.onPress as () => void)();
    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    const [titulo, mensaje, botones] = rnTools.alertMock.mock.calls[0] as [string, string, AlertButtonLike[]];
    expect(titulo).toBe('¿Borrar la firma del cliente?');
    expect(mensaje).toBe('Tendrá que pedirle que firme de nuevo.');
    expect(botones.map((b) => b.text)).toEqual(['Cancelar', 'Borrar firma']);
    expect(botones[0].style).toBe('cancel');
    expect(botones[1].style).toBe('destructive');

    // Sin confirmar, la firma sigue ahí.
    expect(testRuntime.queryByTestId('boton-borrar-firma')).not.toBeNull();
    botones[1].onPress!();
    expect(testRuntime.queryByTestId('boton-borrar-firma')).toBeNull();
    expect(testRuntime.queryByTestId('boton-firmar-cliente')).not.toBeNull();
  });

  it('sin borrador activo no inyecta datos ficticios ALICORP/PLANTA_CALLAO ni sobrescribe SQLite (F2)', async () => {
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    const texto = testRuntime.getTextContent();
    expect(texto).not.toContain('ALICORP S.A.A.');
    expect(texto).not.toContain('PLANTA_CALLAO');
    expect(texto).not.toContain('Marco Ponce');

    // Avanzar más allá de 1.5s: NO debe escribir ningún borrador ficticio en SQLite ni en el store
    await vi.advanceTimersByTimeAsync(3000);
    await flushMicrotasks();

    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(await new BorradorRepository().obtenerActivo(TECNICO_UUID)).toBeNull();
  });

  it('permite adjuntar fotos desde cámara y galería en el formulario general, persiste en SQLite/outbox y confirma al eliminar (B3)', async () => {
    await prepararBorrador({
      servicioTipo: 'DESINSECTACION',
      configServicio: { requiereCertificado: false },
    });

    const fs = new MemoryFilesystemAdapter();
    const archivosRepo = new ArchivosLocalRepository(undefined, fs);
    const jpegCamara = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
    const jpegGaleria = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x47, 0xff, 0xd9]);
    const capturadorFotos: CapturadorFotosPort = {
      capturarDesdeCamara: vi.fn(async () => ({
        uri: 'file:///camera/dss_evidencia.jpg',
        nombre: 'dss_evidencia.jpg',
        mimeType: 'image/jpeg',
        buffer: jpegCamara,
      })),
      seleccionarDeGaleria: vi.fn(async () => ({
        uri: 'file:///gallery/dss_galeria.jpg',
        nombre: 'dss_galeria.jpg',
        mimeType: 'image/jpeg',
        buffer: jpegGaleria,
      })),
    };

    testRuntime.render(FormularioCampoScreen, {
      onVolver: vi.fn(),
      archivosRepo,
      capturadorFotos,
    });

    // El paso de fotos existe antes de "Conformidad y firma"
    abrirListaPasos(testRuntime);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-7'))).toContain('Fotos de evidencia');
    expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-8'))).toContain('Conformidad y firma');
    (testRuntime.getByTestId('paso-fila-7').props.onPress as () => void)();

    // Capturar desde cámara y galería
    await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();
    await (testRuntime.getByTestId('boton-seleccionar-galeria').props.onPress as () => Promise<void>)();

    // Guardar borrador y verificar persistencia en borrador + files_local + outbox REGISTRO_ARCHIVO
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosCampo?.fotos).toHaveLength(2);
    expect(enDisco?.datosCampo?.fotos.map((f) => f.nombre)).toEqual([
      'dss_evidencia.jpg',
      'dss_galeria.jpg',
    ]);

    const archivosGuardados = await archivosRepo.listarPorInspeccion(SERVICIO_UUID, 'PHOTO');
    expect(archivosGuardados).toHaveLength(2);

    const outbox = new OutboxQueue();
    await outbox.inicializar();
    const opsArchivo = outbox
      .obtenerPendientes()
      .filter((p) => p.operacion.tipo === 'REGISTRO_ARCHIVO' && p.operacion.agregadoId === SERVICIO_UUID);
    expect(opsArchivo).toHaveLength(2);

    // Eliminar la primera foto pide confirmación (Cancelar primero, Eliminar destructivo)
    const primeraFotoId = enDisco!.datosCampo!.fotos[0].id;
    (testRuntime.getByTestId(`boton-eliminar-foto-${primeraFotoId}`).props.onPress as () => void)();
    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    const [, , botones] = rnTools.alertMock.mock.calls[0] as [string, string, AlertButtonLike[]];
    expect(botones[0].style).toBe('cancel');
    expect(botones[1].style).toBe('destructive');

    botones[1].onPress!();
    await flushMicrotasks(20);

    expect(testRuntime.queryByTestId(`tarjeta-foto-${primeraFotoId}`)).toBeNull();
    expect(await archivosRepo.listarPorInspeccion(SERVICIO_UUID, 'PHOTO')).toHaveLength(1);
  });

  it('muestra Cantidad utilizada y Unidad de medida en filas separadas de ancho completo con chips >= 48 dp y gap TOKENS.esp.sm (B3)', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({
      servicioTipo: 'DESINSECTACION',
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [insumoId],
      },
    });

    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 3);

    // Marcar insumo como aplicado para mostrar sus campos
    (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoId}`).props.onPress as () => void)();

    const selectorUnidad = testRuntime.getByTestId(`selector-unidad-${insumoId}`);
    const selectorStyle = selectorUnidad.props.style as {
      flexDirection?: string;
      flexWrap?: string;
      gap?: number;
    };
    expect(selectorStyle.flexDirection).toBe('row');
    expect(selectorStyle.flexWrap).toBe('wrap');
    expect(selectorStyle.gap).toBe(TOKENS.esp.sm);

    // Cada chip de unidad cumple minHeight >= 48 y cambia la unidad seleccionada
    const chipMl = testRuntime.getByTestId(`unidad-chip-${insumoId}-ml`);
    const chipStyles = Array.isArray(chipMl.props.style) ? chipMl.props.style : [chipMl.props.style];
    const minHeight = chipStyles.find(
      (s): s is { minHeight: number } => Boolean(s && typeof s === 'object' && 'minHeight' in s),
    )?.minHeight;
    expect(minHeight).toBeGreaterThanOrEqual(48);

    (chipMl.props.onPress as () => void)();
    const chipMlActualizado = testRuntime.getByTestId(`unidad-chip-${insumoId}-ml`);
    expect(
      (chipMlActualizado.props.accessibilityState as { selected?: boolean })?.selected,
    ).toBe(true);
  });

  it('usa ScreenHeader con StatusBadge Borrador y oculta "Hoy" en Vencimiento de insumos (B4)', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({
      servicioTipo: 'DESINSECTACION',
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [insumoId],
      },
    });
    const onVolver = vi.fn();

    testRuntime.render(FormularioCampoScreen, { onVolver });

    expect(testRuntime.queryByTestId('cabecera-formulario')).not.toBeNull();
    expect(testRuntime.queryByTestId('cabecera-formulario-volver')).not.toBeNull();
    const texto = testRuntime.getTextContent();
    expect(texto).toContain('ALICORP S.A.A.');
    expect(texto).toContain('PLANTA_CALLAO · DESINSECTACION');
    expect(texto).toContain('Borrador');

    // Al marcar el insumo como aplicado en el paso 3, Vencimiento no ofrece el atajo "Hoy"
    irAlPaso(testRuntime, 3);
    (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoId}`).props.onPress as () => void)();
    expect(testRuntime.queryByTestId(`input-vencimiento-${insumoId}-hoy`)).toBeNull();
    expect(testRuntime.queryByTestId(`input-vencimiento-${insumoId}-abrir`)).not.toBeNull();
  });

  describe('navegación por pasos', () => {
    const textoProgreso = () => testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'));

    it('recorre los pasos con Siguiente y Anterior, oculta Anterior en el paso 1 e incluye Certificado solo si aplica', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      expect(textoProgreso()).toBe('Paso 1 de 8 · Datos del servicio');
      expect(testRuntime.queryByTestId('boton-paso-anterior')).toBeNull();
      expect(testRuntime.queryByTestId('selector-fecha-servicio-valor')).not.toBeNull();

      const nombres = [
        'Datos del servicio',
        'Herramientas y equipos',
        'Insumos y dosis',
        'Métodos de aplicación',
        'Condiciones ambientales',
        'Diagnóstico y hallazgos',
        'Fotos de evidencia',
        'Conformidad y firma',
      ];
      for (let n = 2; n <= 8; n++) {
        siguientePaso(testRuntime);
        expect(textoProgreso()).toBe(`Paso ${n} de 8 · ${nombres[n - 1]}`);
        expect(testRuntime.queryByTestId('boton-paso-anterior')).not.toBeNull();
      }

      pasoAnterior(testRuntime);
      expect(textoProgreso()).toBe('Paso 7 de 8 · Fotos de evidencia');

      // Con certificado son 9 pasos y el último es Certificado.
      testRuntime.unmount();
      await prepararBorrador({
        servicioId: 'd2222222-2222-4000-8000-000000000002',
        configServicio: { requiereCertificado: true },
      });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      expect(textoProgreso()).toBe('Paso 1 de 9 · Datos del servicio');
      irAlPaso(testRuntime, 9);
      expect(textoProgreso()).toBe('Paso 9 de 9 · Certificado');
      expect(testRuntime.queryByTestId('input-certificado-numero')).not.toBeNull();
      expect(testRuntime.queryByTestId('boton-cerrar-inspeccion')).not.toBeNull();
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).toBeNull();
    });

    it('solo el último paso muestra "Finalizar servicio" y Guardar borrador confirma en línea', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      irAlPaso(testRuntime, 7);
      expect(testRuntime.queryByTestId('boton-cerrar-inspeccion')).toBeNull();
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).not.toBeNull();

      irAlPaso(testRuntime, 8);
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).toBeNull();
      expect(testRuntime.queryByTestId('boton-cerrar-inspeccion')).not.toBeNull();

      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      expect(testRuntime.queryByTestId('confirmacion-borrador-guardado')).not.toBeNull();
      expect(
        testRuntime.getTextContent(testRuntime.getByTestId('confirmacion-borrador-guardado')),
      ).toContain('Borrador guardado');
    });

    it('al finalizar con datos faltantes salta al paso del primer bloque incompleto y muestra el estado en la lista de pasos', async () => {
      const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
      await prepararBorrador({
        configServicio: {
          requiereCertificado: false,
          insumosAutorizados: [insumoId],
          equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
        },
      });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      // Llenar insumos (paso 3), dejar condiciones (paso 5) vacío y saltar al último paso (paso 8).
      irAlPaso(testRuntime, 3);
      (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoId}`).props.onPress as () => void)();
      (testRuntime.getByTestId(`input-lote-${insumoId}`).props.onChangeText as (t: string) => void)('L-1');
      (testRuntime.getByTestId(`input-vencimiento-${insumoId}-abrir`).props.onPress as () => void)();
      (testRuntime.getByTestId(`input-cantidad-${insumoId}`).props.onChangeText as (t: string) => void)('5');
      (testRuntime.getByTestId(`input-zonas-${insumoId}`).props.onChangeText as (t: string) => void)('Nave 1');

      irAlPaso(testRuntime, 8);
      (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
      await flushMicrotasks();

      expect(textoProgreso()).toBe('Paso 5 de 8 · Condiciones ambientales');
      expect(testRuntime.queryByTestId('error-bloque-condiciones')).not.toBeNull();

      abrirListaPasos(testRuntime);
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-3'))).toContain('Completo');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-5'))).toContain('Falta 1 dato');
    });
  });
});
