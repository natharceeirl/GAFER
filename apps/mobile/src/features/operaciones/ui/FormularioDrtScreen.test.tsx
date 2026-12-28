import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OperacionSyncSchema, PayloadEstacionSyncSchema, type ActaServicioDrtBorrador } from '@gafer/contracts';
import { flushMicrotasks, AlertButtonLike } from '../../../test-utils/rn-test-harness';
import { irAlPaso } from '../../../test-utils/drt-pasos';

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
// El reloj y el calendario del sistema son nativos: en pruebas "eligen" siempre 30-nov-2026 a la 01:05 (GAF-120).
vi.mock('../../../shared/ui/selector-sistema', () => ({
  abrirSelectorSistema: vi.fn((_modo: string, _valor: Date, onElegir: (d: Date) => void) => {
    onElegir(new Date(2026, 10, 30, 1, 5));
    return true;
  }),
}));
vi.mock('expo-status-bar', () => ({
  StatusBar: (props: Record<string, unknown>) => ({ type: 'StatusBar', props }),
}));

import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import {
  MemoryFilesystemAdapter,
  configurarFilesystem,
  reiniciarFilesystemPorDefecto,
} from '../../../shared/storage/filesystem';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { useAgendaStore } from '../../agenda/model/agenda';
import { ArchivosLocalRepository } from '../model/archivos-local.repository';
import { BorradorRepository } from '../model/borrador-repository';
import { useBorradorStore } from '../model/use-borrador-store';
import { FormularioDrtScreen } from './FormularioDrtScreen';
import { useAvisoBreve } from '../../../shared/ui/AvisoBreve';

const aviso = () => useAvisoBreve.getState().aviso;
import { crearFuenteDePrueba } from '../../agenda/model/agenda.fixtures';
import type { FormularioCampo } from '../model/formulario-campo';

const TECNICO_UUID = '33333333-3333-4000-8000-000000000001';
const SERVICIO_UUID = 'd1111111-1111-4000-8000-000000000001';

async function prepararBorradorActivo(servicioId = SERVICIO_UUID) {
  await useBorradorStore.getState().iniciarBorrador(servicioId, {
    usuarioId: TECNICO_UUID,
    clienteRazonSocial: 'ALICORP S.A.A.',
    sedeNombre: 'PLANTA_CALLAO',
    numeroOrden: 'ORD-2026-001',
    servicioTipo: 'DESRATIZACION_DRT',
  });
}

/** Acta llenada por el técnico: el formulario no trae ningún valor de fábrica, así que las pruebas la completan. */
async function llenarActaCompleta() {
  const borrador = useBorradorStore.getState().borrador!;
  const acta: ActaServicioDrtBorrador = {
    servicioId: borrador.servicioId,
    clienteRazonSocial: borrador.clienteRazonSocial ?? 'ALICORP S.A.A.',
    sedeDireccion: borrador.sedeNombre ?? 'PLANTA_CALLAO',
    fecha: '2026-11-03',
    areaTratadaM2: 640,
    horaInicio: '08:15',
    horaTermino: '10:40',
    actividad: 'MONITOREO',
    tipoCebo: 'BLOQUE_10G',
    cebosInstalados: 12,
    cebosConsumidos: 0,
    cebosRepuestos: 0,
    tipoTrampa: 'MECANICA',
    trampasInstaladas: 3,
    trampasActivadas: 0,
    roedoresDetectados: [],
    resultadosRecomendaciones: '',
    observacionesCliente: '',
    fotos: [],
    firmas: {
      personalResponsableNombre: 'Juan Perez',
      personalResponsableCargo: 'TECNICO_OPERADOR',
      clienteConformidadNombre: '',
      clienteConformidadCargo: '',
      responsableNoDisponible: false,
      fecha: '2026-11-03',
    },
    planillaEstaciones: [1, 2].map((numero) => ({
      numero,
      estado: 'SIN_ACTIVIDAD' as const,
      tipoCebo: 'BLOQUE_10G',
      cantidadGramos: 20,
      lote: 'L-TEST-01',
      vencimiento: '2027-06-30',
      estadoFisico: 'BUENAS_CONDICIONES' as const,
      huboConsumo: false,
      porcentajeConsumo: 0 as const,
      consumoGramos: 0,
      repuestoGramos: 0,
      cantidadReposicion: 0,
      esInstalacion: false,
    })),
  };
  await useBorradorStore.getState().actualizarDrt(acta, {
    usuarioId: TECNICO_UUID,
    clienteRazonSocial: acta.clienteRazonSocial,
    sedeNombre: acta.sedeDireccion,
    servicioTipo: 'DESRATIZACION_DRT',
  });
}

async function completarConformidadCliente() {
  irAlPaso(testRuntime, 9);
  const inputNombre = testRuntime.getByTestId('input-cliente-conformidad-nombre');
  (inputNombre.props.onChangeText as (t: string) => void)('Carlos Gomez');
  const inputCargo = testRuntime.getByTestId('input-cliente-conformidad-cargo');
  (inputCargo.props.onChangeText as (t: string) => void)('Jefe de Planta');

  // Capturar firma real en FirmaPadModal (F5 / GAF-36)
  (testRuntime.getByTestId('boton-abrir-firma').props.onPress as () => void)();
  const lienzo = testRuntime.getByTestId('lienzo-firma');
  (lienzo.props.onPanResponderGrant as (e: unknown) => void)({
    nativeEvent: { locationX: 25, locationY: 80 },
  });
  (lienzo.props.onPanResponderMove as (e: unknown) => void)({
    nativeEvent: { locationX: 160, locationY: 45 },
  });
  (lienzo.props.onPanResponderRelease as () => void)();
  await (testRuntime.getByTestId('boton-confirmar-firma').props.onPress as () => Promise<void>)();
  await flushMicrotasks();
}

describe('FormularioDrtScreen (F2, F3, F4, F5, F6)', () => {
  let fsMock: MemoryFilesystemAdapter;

  beforeEach(async () => {
    vi.useFakeTimers();
    rnTools.reset();
    useAvisoBreve.getState().cerrar();
    fsMock = new MemoryFilesystemAdapter();
    configurarFilesystem(fsMock);
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useAgendaStore.getState().reiniciarEstado();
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
    reiniciarFilesystemPorDefecto();
    await cerrarBaseDeDatos();
  });

  it('permite registrar gramos de consumo y de repuesto de forma independiente por estación (F4)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const onVolver = vi.fn();

    testRuntime.render(FormularioDrtScreen, { onVolver });
    irAlPaso(testRuntime, 6);

    // Marcar Estación #1 como CON_CONSUMO
    const chipConsumo = testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO');
    (chipConsumo.props.onPress as () => void)();

    // Ingresar 15g de consumo y 25g de repuesto
    const inputConsumo = testRuntime.getByTestId('input-consumo-estacion-1');
    (inputConsumo.props.onChangeText as (t: string) => void)('15');

    const inputRepuesto = testRuntime.getByTestId('input-repuesto-estacion-1');
    (inputRepuesto.props.onChangeText as (t: string) => void)('25');

    // Verificar que los inputs mantienen valores independientes (sin sobrescribirse entre sí)
    expect(testRuntime.getByTestId('input-consumo-estacion-1').props.value).toBe('15');
    expect(testRuntime.getByTestId('input-repuesto-estacion-1').props.value).toBe('25');

    // Persistir manualmente y verificar en SQLite
    const botonGuardar = testRuntime.getByTestId('boton-guardar-borrador');
    await (botonGuardar.props.onPress as () => Promise<void>)();
    // Ni la pantalla ni el aviso de guardado muestran códigos internos o términos técnicos.
    expect(testRuntime.getTextContent()).not.toMatch(/§|\bC1\d\b|SQLite|Durable/);
    for (const [titulo, mensaje] of rnTools.alertMock.mock.calls) {
      expect(`${titulo} ${mensaje ?? ''}`).not.toMatch(/§|\bC1\d\b|SQLite/);
    }
    expect(aviso()?.mensaje ?? '').not.toMatch(/§|\bC1\d\b|SQLite/);

    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].consumoGramos).toBe(15);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].repuestoGramos).toBe(25);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].cantidadReposicion).toBe(25);
  });

  it('tras finalizarServicioDrt, el timer debounced (2.5s) y el botón atrás NO resucitan el borrador (F2)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const onVolver = vi.fn();

    testRuntime.render(FormularioDrtScreen, { onVolver });

    // Editar campos arma el timer debounced de 2.5s
    await completarConformidadCliente();

    // Finalizar ANTES de que venza el timer de 2.5s
    const botonFinalizar = testRuntime.getByTestId('boton-finalizar-drt');
    await (botonFinalizar.props.onPress as () => Promise<void>)();

    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    const botonesConfirmacion = rnTools.alertMock.mock.calls[0][2] as AlertButtonLike[];
    const botonConfirmar = botonesConfirmacion.find((b) => b.text === 'Finalizar servicio');
    expect(botonConfirmar?.onPress).toBeDefined();

    await botonConfirmar!.onPress!();
    await flushMicrotasks();

    // El éxito es un aviso breve (0.6): solo la confirmación fue modal; la pantalla vuelve a la agenda.
    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    expect(aviso()?.mensaje).toMatch(/^Servicio finalizado/);
    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(
      await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID),
    ).toBeNull();

    // 1) Avanzar 5 segundos (más allá del debounce de 2.5s) mientras la pantalla sigue montada
    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();

    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(
      await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID),
    ).toBeNull();

    // 2) Pulsar botón ← VOLVER y botón atrás de hardware en Android mientras sigue abierta la alerta
    const botonVolver = testRuntime.getByTestId('cabecera-drt-volver');
    await (botonVolver.props.onPress as () => Promise<void>)();
    rnTools.triggerHardwareBack();
    await flushMicrotasks();

    // Al finalizar vuelve a la agenda sola (aviso breve, sin «OK»), y luego los dos botones de volver.
    expect(onVolver).toHaveBeenCalledTimes(3);
    expect(useBorradorStore.getState().borrador).toBeNull();
    expect(
      await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID),
    ).toBeNull();

    // Encola 1 REGISTRO_ARCHIVO (firma SVG) + 5 REGISTRO_ESTACION + 1 REGISTRO_SERVICIO_DRT válidas
    const outbox = new OutboxQueue();
    await outbox.inicializar();
    const pendientes = outbox.obtenerPendientes();
    expect(pendientes).toHaveLength(4);
    expect(pendientes.filter((p) => p.operacion.tipo === 'REGISTRO_ARCHIVO')).toHaveLength(1);
    expect(pendientes.filter((p) => p.operacion.tipo === 'REGISTRO_ESTACION')).toHaveLength(2);
    expect(pendientes.filter((p) => p.operacion.tipo === 'REGISTRO_SERVICIO_DRT')).toHaveLength(1);
    for (const p of pendientes) {
      expect(OperacionSyncSchema.safeParse(p.operacion).success).toBe(true);
      if (p.operacion.tipo === 'REGISTRO_ESTACION') {
        expect(PayloadEstacionSyncSchema.safeParse(p.operacion.payload).success).toBe(true);
      }
    }
  });

  it('persiste la firma capturada en FirmaPadModal en files_local (.png) y filesystem sin duplicar Base64 en el acta (F5)', async () => {
    await prepararBorradorActivo();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

    await completarConformidadCliente();

    // Verificar fila SIGNATURE en files_local y archivo SVG real en filesystem
    const archivosRepo = new ArchivosLocalRepository();
    const firmas = await archivosRepo.listarPorInspeccion(SERVICIO_UUID, 'SIGNATURE');
    expect(firmas).toHaveLength(1);
    expect(firmas[0].mime_type).toBe('image/png');
    expect(firmas[0].local_path_relative).toMatch(/\/signatures\/SIG_.*\.png$/);
    expect(firmas[0].pinned).toBe(1);
    expect(await fsMock.existe(firmas[0].local_path_relative)).toBe(true);
    expect(await fsMock.obtenerTamanoBytes(firmas[0].local_path_relative)).toBeGreaterThan(8);

    // Guardar borrador y verificar que referencia el archivo sin duplicar Base64 (§13.2)
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const borradorEnDisco = await new BorradorRepository().obtenerPorServicioId(
      SERVICIO_UUID,
      TECNICO_UUID,
    );
    expect(borradorEnDisco?.datosDrt?.firmas.firmaArchivoId).toBe(firmas[0].file_id);
    expect(borradorEnDisco?.datosDrt?.firmas.firmaRutaLocalRelativa).toBe(
      firmas[0].local_path_relative,
    );
    expect(borradorEnDisco?.datosDrt?.firmas.firmaDigitalBase64).toBeUndefined();
  });

  it('impide finalizar si no existe usuario autenticado con UUID válido en vez de usar fallback "tecnico-local-01" (F5)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    useAuthStore.setState({ usuario: null });
    const onVolver = vi.fn();

    testRuntime.render(FormularioDrtScreen, { onVolver });
    await completarConformidadCliente();

    const botonFinalizar = testRuntime.getByTestId('boton-finalizar-drt');
    await (botonFinalizar.props.onPress as () => Promise<void>)();

    expect(rnTools.alertMock).not.toHaveBeenCalled();
    expect(aviso()?.mensaje).toMatch(/No se pudo identificar al técnico/);

    const outbox = new OutboxQueue();
    await outbox.inicializar();
    // Ninguna operación de cierre de servicio DRT debe haberse encolado
    expect(
      outbox.obtenerPendientes().filter((p) => p.operacion.tipo === 'REGISTRO_SERVICIO_DRT'),
    ).toHaveLength(0);
    expect(useBorradorStore.getState().borrador?.servicioId).toBe(SERVICIO_UUID);
  });

  it('flujo completo desde visita semilla de agenda hasta finalizar y encolar OperacionSync válida (F3, F5)', async () => {
    await useAgendaStore.getState().cargarAgenda(TECNICO_UUID, crearFuenteDePrueba(TECNICO_UUID));
    const primeraVisita = useAgendaStore.getState().items[0];
    const iniciada = await useAgendaStore.getState().iniciarAtencionVisita(primeraVisita.id);
    expect(iniciada).toBe(true);
    await llenarActaCompleta();

    const onVolver = vi.fn();
    testRuntime.render(FormularioDrtScreen, { onVolver });
    await completarConformidadCliente();

    const botonFinalizar = testRuntime.getByTestId('boton-finalizar-drt');
    await (botonFinalizar.props.onPress as () => Promise<void>)();

    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    expect(rnTools.alertMock.mock.calls[0][0]).toBe('Finalizar servicio');

    const botones = rnTools.alertMock.mock.calls[0][2] as AlertButtonLike[];
    await botones.find((b) => b.text === 'Finalizar servicio')!.onPress!();
    await flushMicrotasks();

    const outbox = new OutboxQueue();
    await outbox.inicializar();
    const pendientes = outbox.obtenerPendientes();
    expect(pendientes).toHaveLength(4);
    expect(pendientes.filter((p) => p.operacion.tipo === 'REGISTRO_ARCHIVO')).toHaveLength(1);
    expect(pendientes.filter((p) => p.operacion.tipo === 'REGISTRO_ESTACION')).toHaveLength(2);
    expect(pendientes.filter((p) => p.operacion.tipo === 'REGISTRO_SERVICIO_DRT')).toHaveLength(1);
    for (const p of pendientes) {
      expect(OperacionSyncSchema.safeParse(p.operacion).success).toBe(true);
      expect(p.operacion.agregadoId).toBe(primeraVisita.servicioId);
      expect(p.operacion.actorId).toBe(TECNICO_UUID);
      if (p.operacion.tipo === 'REGISTRO_ESTACION') {
        expect(PayloadEstacionSyncSchema.safeParse(p.operacion.payload).success).toBe(true);
      }
    }
  });

  it('editar Gramos Base actualiza consumoGramos, repuestoGramos y cantidadReposicion en UI y sync (PR35-F1)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const onVolver = vi.fn();

    testRuntime.render(FormularioDrtScreen, { onVolver });
    await completarConformidadCliente();
    irAlPaso(testRuntime, 6);

    // Estación #1: marcar CON_CONSUMO y seleccionar 50% (base 20g -> consumo 10g, reposición 10g)
    (testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.onPress as () => void)();
    (testRuntime.getByTestId('chip-porcentaje-estacion-1-50').props.onPress as () => void)();

    expect(testRuntime.getByTestId('input-consumo-estacion-1').props.value).toBe('10');
    expect(testRuntime.getByTestId('input-repuesto-estacion-1').props.value).toBe('10');

    // Corregir Gramos Base a 40g -> consumo 20g y reposición 20g tanto en UI como en sync
    (testRuntime.getByTestId('input-gramos-base-estacion-1').props.onChangeText as (t: string) => void)('40');

    expect(testRuntime.getByTestId('input-consumo-estacion-1').props.value).toBe('20');
    expect(testRuntime.getByTestId('input-repuesto-estacion-1').props.value).toBe('20');

    // Finalizar y comprobar payload sincronizado
    irAlPaso(testRuntime, 9);
    await (testRuntime.getByTestId('boton-finalizar-drt').props.onPress as () => Promise<void>)();
    const botones = rnTools.alertMock.mock.calls[0][2] as AlertButtonLike[];
    await botones.find((b) => b.text === 'Finalizar servicio')!.onPress!();
    await flushMicrotasks();

    const outbox = new OutboxQueue();
    await outbox.inicializar();
    const opEst1 = outbox
      .obtenerPendientes()
      .find(
        (p) =>
          p.operacion.tipo === 'REGISTRO_ESTACION' &&
          (p.operacion.payload as Record<string, unknown>).numeroEstacion === 1,
      );
    expect(opEst1).toBeDefined();
    expect(opEst1?.operacion.payload.consumoGramos).toBe(20);
    expect(opEst1?.operacion.payload.cantidadReposicion).toBe(20);
  });

  it('mantiene coherencia entre estado de estación y consumo (CON_CONSUMO abre porcentajes >0%, SIN_ACCESO limpia consumo) (PR35-F2)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const onVolver = vi.fn();

    testRuntime.render(FormularioDrtScreen, { onVolver });
    irAlPaso(testRuntime, 6);

    // Tocar CON_CONSUMO abre porcentajes (25..100, sin 0%) y marca huboConsumo=true
    (testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('chip-porcentaje-estacion-1-0')).toBeNull();
    expect(testRuntime.getByTestId('chip-porcentaje-estacion-1-50')).toBeDefined();

    // Seleccionar 50% (10g)
    (testRuntime.getByTestId('chip-porcentaje-estacion-1-50').props.onPress as () => void)();
    expect(testRuntime.getByTestId('input-consumo-estacion-1').props.value).toBe('10');

    // Cambiar a SIN_ACCESO debe limpiar huboConsumo y cerrar controles de consumo
    (testRuntime.getByTestId('chip-estado-estacion-SIN_ACCESO').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('input-consumo-estacion-1')).toBeNull();

    // Guardar borrador y verificar que no quedó consumo residual
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].estado).toBe('SIN_ACCESO');
    expect(enDisco?.datosDrt?.planillaEstaciones[0].huboConsumo).toBe(false);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].porcentajeConsumo).toBe(0);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].consumoGramos).toBe(0);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].cantidadReposicion).toBe(0);
  });

  it('activar Primera Visita preserva tipoCebo y cantidadGramos personalizados de las estaciones (PR35-F4)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const onVolver = vi.fn();

    testRuntime.render(FormularioDrtScreen, { onVolver });
    irAlPaso(testRuntime, 6);

    // Personalizar Estación #1 a PASTA y 40g
    (testRuntime.getByTestId('chip-cebo-estacion-1-PASTA').props.onPress as () => void)();
    (testRuntime.getByTestId('input-gramos-base-estacion-1').props.onChangeText as (t: string) => void)('40');

    // Alternar Primera Visita (Instalación)
    (testRuntime.getByTestId('chip-primera-visita-true').props.onPress as () => void)();

    expect(testRuntime.getByTestId('input-gramos-base-estacion-1').props.value).toBe('40');

    // Guardar borrador y verificar persistencia
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.primeraVisita).toBe(true);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].esInstalacion).toBe(true);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].tipoCebo).toBe('PASTA');
    expect(enDisco?.datosDrt?.planillaEstaciones[0].cantidadGramos).toBe(40);
  });

  it('en modo solo lectura deshabilita todos los controles, firma y galería, y BackHandler tras bloqueo no sobrescribe el borrador (PR37-F3)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const onVolver = vi.fn();
    const spyGuardarDrt = vi.spyOn(BorradorRepository.prototype, 'guardarDrt');

    testRuntime.render(FormularioDrtScreen, { onVolver });

    // Guardar una versión inicial antes de que la inspección se bloquee externamente
    (testRuntime.getByTestId('input-cliente-razon-social').props.onChangeText as (t: string) => void)(
      'ALICORP ORIGINAL',
    );
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    spyGuardarDrt.mockClear();

    // Bloquear la inspección dinámicamente (simula cierre remoto/409 mientras la pantalla ya estaba montada)
    await useBorradorStore
      .getState()
      .marcarBloqueada(SERVICIO_UUID, { usuarioId: TECNICO_UUID, cerradoPor: 'Pedro Gomez' });
    await flushMicrotasks();

    expect(testRuntime.queryByTestId('banner-barra-bloqueada')).not.toBeNull();
    expect(testRuntime.queryByTestId('boton-guardar-borrador')).toBeNull();
    expect(testRuntime.queryByTestId('boton-finalizar-drt')).toBeNull();

    // Todos los TextInput de todos los pasos deben quedar editable=false y rechazar ediciones
    let totalInputs = 0;
    for (const n of [1, 3, 4, 6, 8, 9]) {
      irAlPaso(testRuntime, n);
      const textInputs = testRuntime.findAll((x) => x.type === 'TextInput');
      totalInputs += textInputs.length;
      for (const input of textInputs) {
        expect(input.props.editable).toBe(false);
      }
    }
    expect(totalInputs).toBeGreaterThan(5);
    irAlPaso(testRuntime, 1);
    (testRuntime.getByTestId('input-cliente-razon-social').props.onChangeText as (t: string) => void)(
      'INTENTO MUTACION',
    );
    expect(testRuntime.getByTestId('input-cliente-razon-social').props.value).toBe('ALICORP ORIGINAL');

    // Chips, selector de estación, +1, botón de firma y galería deben estar deshabilitados
    irAlPaso(testRuntime, 2);
    expect(testRuntime.getByTestId('chip-actividad-EVALUACION').props.disabled).toBe(true);
    irAlPaso(testRuntime, 6);
    expect(testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.disabled).toBe(true);
    expect(testRuntime.getByTestId('chip-primera-visita-true').props.disabled).toBe(true);
    expect(testRuntime.getByTestId('boton-agregar-estacion-1').props.disabled).toBe(true);
    irAlPaso(testRuntime, 7);
    expect(testRuntime.getByTestId('boton-capturar-camara').props.disabled).toBe(true);
    expect(testRuntime.getByTestId('boton-seleccionar-galeria').props.disabled).toBe(true);
    irAlPaso(testRuntime, 9);
    expect(testRuntime.getByTestId('boton-abrir-firma').props.disabled).toBe(true);
    // En solo lectura se puede recorrer el acta, pero no hay "Finalizar servicio".
    expect(testRuntime.queryByTestId('boton-finalizar-drt')).toBeNull();

    // Intentar abrir firma no debe abrir FirmaPadModal
    (testRuntime.getByTestId('boton-abrir-firma').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('lienzo-firma')).toBeNull();

    // Presionar Atrás de hardware en Android tras el bloqueo NO debe guardar sobre el borrador bloqueado
    rnTools.triggerHardwareBack();
    await flushMicrotasks();

    expect(onVolver).toHaveBeenCalledTimes(1);
    expect(spyGuardarDrt).not.toHaveBeenCalled();
    spyGuardarDrt.mockRestore();
  });

  it('mutar estaciones en pantalla asigna actualizadoEn y actualizadoPor para LWW real (PR37-F5)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    (testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.onPress as () => void)();
    (testRuntime.getByTestId('input-consumo-estacion-1').props.onChangeText as (t: string) => void)('12');
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();

    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    const est1 = enDisco?.datosDrt?.planillaEstaciones.find((e) => e.numero === 1);
    expect(est1?.actualizadoEn).toBeDefined();
    expect(Number.isNaN(new Date(est1!.actualizadoEn!).getTime())).toBe(false);
    expect(est1?.actualizadoPor).toBe('Juan Perez');
  });

  it('muestra "Borrador sin guardar" cuando el borrador aún no tiene timestamp en lugar de una hora ficticia (PR37-F6)', () => {
    useBorradorStore.setState({ borrador: null, colaEnvioPendiente: false, errorPersistencia: null });
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

    const banner = testRuntime.getByTestId('banner-borrador-info');
    expect(testRuntime.getTextContent(banner)).toContain('Borrador sin guardar');
  });

  it('handleFinalizarServicio marca cerradaEnRevision y cerradoPor en el acta encolada y refleja fusiones remotas LWW (PR37-F8)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const onVolver = vi.fn();
    testRuntime.render(FormularioDrtScreen, { onVolver });

    // Guardar borrador inicial y aplicar fusión remota LWW desde el store
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const borradorLocal = useBorradorStore.getState().borrador!;
    await useBorradorStore.getState().fusionarBorradorRemoto(
      SERVICIO_UUID,
      {
        ...borradorLocal.datosDrt!,
        planillaEstaciones: [
          {
            numero: 6,
            estado: 'CON_CONSUMO',
            huboConsumo: true,
            porcentajeConsumo: 50,
            consumoGramos: 10,
            repuestoGramos: 10,
            cantidadReposicion: 10,
            tipoCebo: 'BLOQUE_10G',
            cantidadGramos: 20,
            lote: 'L-2026-01',
            vencimiento: '2026-12-31',
            estadoFisico: 'BUENAS_CONDICIONES',
            actualizadoEn: '2026-11-03T12:00:00Z',
            actualizadoPor: 'Pedro Gomez',
          },
        ],
      },
      { usuarioId: TECNICO_UUID },
    );
    await flushMicrotasks();

    // La estación #6 fusionada desde el colaborador debe aparecer en pantalla
    irAlPaso(testRuntime, 6);
    expect(testRuntime.queryByTestId('tile-estacion-6')).not.toBeNull();
    (testRuntime.getByTestId('tile-estacion-6').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('input-consumo-estacion-6')).not.toBeNull();

    await completarConformidadCliente();
    await (testRuntime.getByTestId('boton-finalizar-drt').props.onPress as () => Promise<void>)();
    const botones = rnTools.alertMock.mock.calls.at(-1)![2] as AlertButtonLike[];
    await botones.find((b) => b.text === 'Finalizar servicio')!.onPress!();
    await flushMicrotasks();

    const outbox = new OutboxQueue();
    await outbox.inicializar();
    const opDrt = outbox
      .obtenerPendientes()
      .find((p) => p.operacion.tipo === 'REGISTRO_SERVICIO_DRT');
    expect(opDrt).toBeDefined();
    expect(opDrt?.operacion.payload.cerradaEnRevision).toBe(true);
    expect(opDrt?.operacion.payload.cerradoPor).toBe('Juan Perez');
  });

  it('un acta nueva arranca vacía, sin datos de ejemplo, y no deja finalizar hasta llenarla (Rainherz #32)', async () => {
    await prepararBorradorActivo();
    const onVolver = vi.fn();

    testRuntime.render(FormularioDrtScreen, { onVolver });
    completarConformidadCliente();

    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    const acta = enDisco!.datosDrt!;
    expect(acta.servicioId).toBe(SERVICIO_UUID);
    expect(acta.clienteRazonSocial).toBe('ALICORP S.A.A.');
    expect(acta.areaTratadaM2).toBeUndefined();
    expect(acta.horaInicio).toBe('');
    expect(acta.horaTermino).toBe('');
    expect(acta.actividad).toBeUndefined();
    expect(acta.tipoCebo).toBeUndefined();
    expect(acta.cebosInstalados).toBeUndefined();
    expect(acta.tipoTrampa).toBeUndefined();
    expect(acta.trampasInstaladas).toBeUndefined();
    expect(acta.planillaEstaciones).toEqual([]);

    await (testRuntime.getByTestId('boton-finalizar-drt').props.onPress as () => Promise<void>)();
    // Dice cuántos datos faltan y lleva al primero; no una lista de códigos (GAF-117).
    expect(aviso()?.mensaje).toMatch(/^Faltan \d+ datos\. /);
    expect(aviso()?.mensaje).toContain('Hora de inicio');
    expect(testRuntime.getByTestId('tira-faltantes')).toBeDefined();
    expect(aviso()?.mensaje).toMatch(/Lo llevamos al primero: .+ \(paso 1, Datos generales\)\./);
    expect(rnTools.alertMock).not.toHaveBeenCalled();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toBe('Paso 1 de 9 · Datos generales');
    expect(testRuntime.getByTestId('faltantes-seccion-1')).toBeDefined();
    const outbox = new OutboxQueue();
    await outbox.inicializar();
    expect(outbox.obtenerPendientes()).toHaveLength(0);
  });

  it('captura tipo de dispositivo y retiro por estación y los guarda en el borrador; ya no pide X/Y (GAF-62, GAF-102)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    (testRuntime.getByTestId('chip-estacion-dispositivo-1-TRAMPA_GOLPE').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('input-estacion-pos-x-1')).toBeNull();
    expect(testRuntime.queryByTestId('input-estacion-pos-y-1')).toBeNull();
    // El editor muestra una estación a la vez: se pasa a la 2 con "Estación siguiente".
    (testRuntime.getByTestId('boton-estacion-siguiente').props.onPress as () => void)();
    (testRuntime.getByTestId('toggle-estacion-retirada-2').props.onPress as () => void)();
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0]).toMatchObject({ tipoDispositivo: 'TRAMPA_GOLPE', tipoEstacion: 'TRAMPA_MECANICA' });
    expect(enDisco?.datosDrt?.planillaEstaciones[1].retirada).toBe(true);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].retirada).toBeUndefined();
  });

  it('elige el tipo de dispositivo por estación: cebo raticida por defecto y, en una trampa, captura en lugar de consumo (GAF-102)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    const chip = (tipo: string) => testRuntime.getByTestId(`chip-estacion-dispositivo-1-${tipo}`);
    const seleccionado = (tipo: string) => (chip(tipo).props.accessibilityState as { selected: boolean }).selected;
    for (const texto of ['Cebo raticida', 'Trampa de goma', 'Trampa de golpe', 'Trampa de captura']) {
      expect(testRuntime.getTextContent()).toContain(texto);
    }
    // Sin tipo guardado ni forma anterior, la estación es cebo raticida y muestra lo propio del cebo.
    expect(seleccionado('CEBO_RATICIDA')).toBe(true);
    expect(seleccionado('TRAMPA_GOMA')).toBe(false);
    expect(testRuntime.queryByTestId('input-gramos-base-estacion-1')).not.toBeNull();
    expect(testRuntime.queryByTestId('input-lote-estacion-1')).not.toBeNull();
    expect(testRuntime.queryByTestId('selector-vencimiento-1-abrir')).not.toBeNull();

    (chip('TRAMPA_GOMA').props.onPress as () => void)();
    expect(seleccionado('TRAMPA_GOMA')).toBe(true);
    // Una trampa no tiene gramos, lote, vencimiento, consumo ni reposición de cebo: registra si hubo captura.
    expect(testRuntime.queryByTestId('input-gramos-base-estacion-1')).toBeNull();
    expect(testRuntime.queryByTestId('input-lote-estacion-1')).toBeNull();
    expect(testRuntime.queryByTestId('selector-vencimiento-1-abrir')).toBeNull();
    // El atrayente es opcional: se puede quitar.
    expect(testRuntime.getTextContent()).toContain('Atrayente (opcional)');
    (testRuntime.getByTestId('chip-cebo-estacion-1-BLOQUE_10G').props.onPress as () => void)();
    expect(
      (testRuntime.getByTestId('chip-cebo-estacion-1-BLOQUE_10G').props.accessibilityState as { selected: boolean }).selected,
    ).toBe(false);
    (testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('chip-porcentaje-estacion-1-25')).toBeNull();
    expect(testRuntime.queryByTestId('input-consumo-estacion-1')).toBeNull();
    expect(testRuntime.getTextContent()).toContain('Con captura');

    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0]).toMatchObject({
      tipoDispositivo: 'TRAMPA_GOMA',
      tipoEstacion: 'TRAMPA_MECANICA',
      estado: 'CON_CONSUMO',
      huboConsumo: true,
    });
    expect(enDisco?.datosDrt?.planillaEstaciones[1].tipoDispositivo).toBeUndefined();

    // La trampa con captura no deja faltantes de gramos ni porcentaje: el acta se cierra y encola el tipo elegido.
    await completarConformidadCliente();
    await (testRuntime.getByTestId('boton-finalizar-drt').props.onPress as () => Promise<void>)();
    const botones = rnTools.alertMock.mock.calls.at(-1)![2] as AlertButtonLike[];
    await botones.find((b) => b.text === 'Finalizar servicio')!.onPress!();
    await flushMicrotasks();

    const outbox = new OutboxQueue();
    await outbox.inicializar();
    const estaciones = outbox.obtenerPendientes().filter((p) => p.operacion.tipo === 'REGISTRO_ESTACION');
    const payload = (n: number) => estaciones.find((p) => p.operacion.payload.numeroEstacion === n)!.operacion.payload;
    expect(payload(1)).toMatchObject({ tipoDispositivo: 'TRAMPA_GOMA', estadoEstacion: 'CON_CONSUMO', huboConsumo: true });
    for (const campo of ['porcentajeConsumo', 'cantidadGramos', 'tipoCebo', 'lote', 'vencimiento']) expect(payload(1)).not.toHaveProperty(campo);
    // La estación 2 no se tocó: el servidor conserva su tipo.
    expect(payload(2)).not.toHaveProperty('tipoDispositivo');
    for (const p of estaciones) expect(PayloadEstacionSyncSchema.safeParse(p.operacion.payload).success).toBe(true);
  });

  it('replicar el cebo toma la primera estación de cebo raticida y no toca las trampas (GAF-102)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    (testRuntime.getByTestId('chip-estacion-dispositivo-1-TRAMPA_CAPTURA').props.onPress as () => void)();
    (testRuntime.getByTestId('boton-estacion-siguiente').props.onPress as () => void)();
    (testRuntime.getByTestId('input-lote-estacion-2').props.onChangeText as (t: string) => void)('L-NUEVO');
    (testRuntime.getByTestId('boton-replicar-cebo').props.onPress as () => void)();

    expect(aviso()?.mensaje).toMatch(/^Cebo replicado/);
    expect(aviso()?.mensaje).toContain('lote L-NUEVO');
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    // La trampa conserva lo que tenía: no recibe la formulación.
    expect(enDisco?.datosDrt?.planillaEstaciones[0]).toMatchObject({ tipoDispositivo: 'TRAMPA_CAPTURA', lote: 'L-TEST-01' });
    expect(enDisco?.datosDrt?.planillaEstaciones[1].lote).toBe('L-NUEVO');
  });

  it('una estación registrada antes como cuadrado queda sin tipo elegido y pide elegir la trampa (GAF-102)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const borrador = useBorradorStore.getState().borrador!;
    const acta = borrador.datosDrt!;
    await useBorradorStore.getState().actualizarDrt(
      { ...acta, planillaEstaciones: acta.planillaEstaciones.map((e) => (e.numero === 1 ? { ...e, tipoEstacion: 'TRAMPA_MECANICA' as const } : e)) },
      { usuarioId: TECNICO_UUID, clienteRazonSocial: acta.clienteRazonSocial, sedeNombre: acta.sedeDireccion, servicioTipo: 'DESRATIZACION_DRT' },
    );
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    for (const tipo of ['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA']) {
      const estado = testRuntime.getByTestId(`chip-estacion-dispositivo-1-${tipo}`).props.accessibilityState as { selected: boolean };
      expect(estado.selected).toBe(false);
    }
    expect(testRuntime.getByTestId('pista-dispositivo-sin-especificar-1')).toBeDefined();
    // Mientras no se elija, se conserva lo de antes: los campos del cebo siguen a la vista.
    expect(testRuntime.queryByTestId('input-gramos-base-estacion-1')).not.toBeNull();
  });

  it('elige el plano de cada estación entre los del proyecto, sin asignar ninguno por defecto, y lo guarda (GAF-111)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    const PLANO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const PLANO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const planos = [
      { id: PLANO_A, proyectoId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nombre: 'Planta baja', puntos: [], cerrado: true },
      { id: PLANO_B, proyectoId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nombre: 'Azotea', puntos: [], cerrado: false },
    ];
    const fuentePlanos = {
      obtener: vi.fn().mockResolvedValue(planos),
      cache: { guardar: vi.fn().mockResolvedValue(undefined), obtener: vi.fn().mockResolvedValue(null) },
    };
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn(), proyectoId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', fuentePlanos });
    irAlPaso(testRuntime, 6);
    await vi.waitFor(() => expect(testRuntime.getByTestId(`chip-estacion-plano-1-${PLANO_A}`)).toBeDefined());

    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    let enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].planoId).toBeUndefined();

    (testRuntime.getByTestId(`chip-estacion-plano-1-${PLANO_B}`).props.onPress as () => void)();
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].planoId).toBe(PLANO_B);
    expect(enDisco?.datosDrt?.planillaEstaciones[1].planoId).toBeUndefined();

    // Tocar de nuevo el mismo plano lo quita.
    (testRuntime.getByTestId(`chip-estacion-plano-1-${PLANO_B}`).props.onPress as () => void)();
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].planoId).toBeUndefined();
  });

  it('las horas y la fecha se eligen con selectores, no se escriben (GAF-118)', async () => {
    await prepararBorradorActivo();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

    expect(testRuntime.getTextContent()).toContain('--:--');
    (testRuntime.getByTestId('selector-hora-inicio-abrir').props.onPress as () => void)();
    expect(testRuntime.getTextContent()).toContain('01:05');
    (testRuntime.getByTestId('selector-hora-termino-ahora').props.onPress as () => void)();

    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.horaInicio).toBe('01:05');
  });

  it('los pasos conservan lo escrito, y la planilla muestra una estación a la vez (GAF-119)', async () => {
    await prepararBorradorActivo();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

    irAlPaso(testRuntime, 6);
    (testRuntime.getByTestId('cantidad-agregar-5').props.onPress as () => void)();
    (testRuntime.getByTestId('boton-agregar-estacion-1').props.onPress as () => void)();
    await flushMicrotasks();
    // El tablero tiene una casilla por estación y solo se edita la elegida (la primera agregada).
    expect(testRuntime.getByTestId('tile-estacion-5')).toBeDefined();
    expect(testRuntime.getByTestId('estacion-card-1')).toBeDefined();
    expect(testRuntime.queryByTestId('estacion-card-5')).toBeNull();
    expect(testRuntime.queryByTestId('input-gramos-base-estacion-5')).toBeNull();
    (testRuntime.getByTestId('tile-estacion-5').props.onPress as () => void)();
    expect(testRuntime.getByTestId('estacion-card-5')).toBeDefined();
    expect(testRuntime.queryByTestId('estacion-card-1')).toBeNull();

    // Cambiar de paso no borra lo que se escribió en otro.
    irAlPaso(testRuntime, 1);
    (testRuntime.getByTestId('input-cliente-razon-social').props.onChangeText as (t: string) => void)('CLIENTE EDITADO');
    irAlPaso(testRuntime, 6);
    irAlPaso(testRuntime, 1);
    expect(testRuntime.getByTestId('input-cliente-razon-social').props.value).toBe('CLIENTE EDITADO');
    expect(testRuntime.getByTestId('selector-fecha-valor')).toBeDefined();
  });

  it('el tablero dibuja una casilla por estación con etiqueta accesible y leyenda en palabras completas (Fase B)', async () => {
    await prepararBorradorActivo();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    (testRuntime.getByTestId('cantidad-agregar-5').props.onPress as () => void)();
    (testRuntime.getByTestId('boton-agregar-estacion-1').props.onPress as () => void)();
    await flushMicrotasks();

    expect(testRuntime.getByTestId('tablero-estaciones')).toBeDefined();
    for (const n of [1, 2, 3, 4, 5]) {
      const tile = testRuntime.getByTestId(`tile-estacion-${n}`);
      expect(tile.props.accessibilityLabel).toBe(`Estación ${n}, intacta, incompleta`);
      expect(tile.props.accessibilityRole).toBe('button');
    }
    expect(testRuntime.getTextContent(testRuntime.getByTestId('leyenda-estaciones'))).toBe(
      '5 estaciones · 5 incompletas',
    );
    expect(testRuntime.getTextContent()).not.toContain('Sin act.');
  });

  it('una estación completa con consumo lo dice en la etiqueta de su casilla y en la leyenda (Fase B)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    expect(testRuntime.getByTestId('tile-estacion-1').props.accessibilityLabel).toBe('Estación 1, intacta, completa');
    (testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.onPress as () => void)();

    expect(testRuntime.getByTestId('tile-estacion-1').props.accessibilityLabel).toBe('Estación 1, con consumo, completa');
    expect(testRuntime.getByTestId('tile-estacion-2').props.accessibilityLabel).toBe('Estación 2, intacta, completa');
    expect(testRuntime.getTextContent(testRuntime.getByTestId('leyenda-estaciones'))).toBe(
      '2 estaciones · 1 intacta · 1 con consumo',
    );
  });

  it('un solo control "Estado de la estación" escribe los mismos datos que antes escribían estado y consumo (Fase B)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    // Ya no existe la pregunta repetida "¿Hubo consumo de cebo?".
    expect(testRuntime.queryByTestId('chip-consumo-si-estacion-1')).toBeNull();
    expect(testRuntime.queryByTestId('chip-consumo-no-estacion-1')).toBeNull();
    expect(testRuntime.queryByTestId('chip-porcentaje-estacion-1-25')).toBeNull();

    // Con consumo: estado + huboConsumo + 25 % (base 20 g -> 5 g), y aparecen porcentajes y gramos.
    (testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.onPress as () => void)();
    expect(testRuntime.getByTestId('chip-porcentaje-estacion-1-25')).toBeDefined();
    expect(testRuntime.getByTestId('input-consumo-estacion-1').props.value).toBe('5');
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    let enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    let est1 = enDisco?.datosDrt?.planillaEstaciones[0];
    expect(est1?.estado).toBe('CON_CONSUMO');
    expect(est1?.huboConsumo).toBe(true);
    expect(est1?.porcentajeConsumo).toBe(25);
    expect(est1?.consumoGramos).toBe(5);
    expect(est1?.cantidadReposicion).toBe(5);

    // Intacta: sin consumo, todo en cero y se ocultan los campos de consumo.
    (testRuntime.getByTestId('chip-estado-estacion-SIN_ACTIVIDAD').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('input-consumo-estacion-1')).toBeNull();
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    est1 = enDisco?.datosDrt?.planillaEstaciones[0];
    expect(est1?.estado).toBe('SIN_ACTIVIDAD');
    expect(est1?.huboConsumo).toBe(false);
    expect(est1?.porcentajeConsumo).toBe(0);
    expect(est1?.consumoGramos).toBe(0);
    expect(est1?.repuestoGramos).toBe(0);
  });

  it('Estación anterior y siguiente recorren la planilla y se desactivan en los extremos (Fase B)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    expect(testRuntime.getTextContent(testRuntime.getByTestId('estacion-card-1'))).toContain('Estación 1 de 2');
    expect((testRuntime.getByTestId('boton-estacion-anterior').props.accessibilityState as { disabled: boolean }).disabled).toBe(true);

    (testRuntime.getByTestId('boton-estacion-siguiente').props.onPress as () => void)();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('estacion-card-2'))).toContain('Estación 2 de 2');
    expect((testRuntime.getByTestId('boton-estacion-siguiente').props.accessibilityState as { disabled: boolean }).disabled).toBe(true);
    expect((testRuntime.getByTestId('tile-estacion-2').props.accessibilityState as { selected: boolean }).selected).toBe(true);

    (testRuntime.getByTestId('boton-estacion-anterior').props.onPress as () => void)();
    expect(testRuntime.getByTestId('estacion-card-1')).toBeDefined();
  });

  it('el vencimiento del cebo no ofrece "Hoy" y finalizar con datos pendientes lleva a esa estación (Fase B)', async () => {
    await prepararBorradorActivo();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);
    (testRuntime.getByTestId('cantidad-agregar-5').props.onPress as () => void)();
    (testRuntime.getByTestId('boton-agregar-estacion-1').props.onPress as () => void)();
    await flushMicrotasks();

    expect(testRuntime.getByTestId('selector-vencimiento-1-abrir')).toBeDefined();
    expect(testRuntime.queryByTestId('selector-vencimiento-1-hoy')).toBeNull();
    expect((testRuntime.getByTestId('cantidad-agregar-10').props.accessibilityRole as string)).toBe('radio');

  });

  it('al finalizar con datos pendientes en una estación, el editor pasa a esa estación (Fase B)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    await completarConformidadCliente();
    irAlPaso(testRuntime, 6);

    // La estación 2 se queda sin lote; el técnico vuelve a la 1 y toca "Finalizar servicio".
    (testRuntime.getByTestId('boton-estacion-siguiente').props.onPress as () => void)();
    (testRuntime.getByTestId('input-lote-estacion-2').props.onChangeText as (t: string) => void)('');
    expect(testRuntime.getByTestId('tile-estacion-2').props.accessibilityLabel).toBe('Estación 2, intacta, incompleta');
    (testRuntime.getByTestId('boton-estacion-anterior').props.onPress as () => void)();
    expect(testRuntime.getByTestId('estacion-card-1')).toBeDefined();

    irAlPaso(testRuntime, 9);
    await (testRuntime.getByTestId('boton-finalizar-drt').props.onPress as () => Promise<void>)();
    expect(testRuntime.getByTestId('estacion-card-2')).toBeDefined();
    expect(testRuntime.queryByTestId('estacion-card-1')).toBeNull();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('estacion-card-2'))).toContain('Debe especificar el lote');
  });

  it('guardar borrador manualmente muestra confirmación en línea sin abrir Alert bloqueante (Fase A)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();

    expect(rnTools.alertMock).not.toHaveBeenCalled();
    const confirmacion = testRuntime.getByTestId('confirmacion-borrador-guardado');
    expect(confirmacion.props.accessibilityLiveRegion).toBe('polite');
    expect(testRuntime.getTextContent(confirmacion)).toMatch(/^Borrador guardado · \d{2}:\d{2}$/);
    expect(testRuntime.getByTestId('barra-sincronizacion')).toBeDefined();
  });

  it('acepta coma decimal ("12,5") en gramos de estación y la guarda como 12.5 con teclado decimal-pad (Fase A)', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    const inputBase = testRuntime.getByTestId('input-gramos-base-estacion-1');
    expect(inputBase.props.keyboardType).toBe('decimal-pad');
    (inputBase.props.onChangeText as (t: string) => void)('12,5');

    (testRuntime.getByTestId('chip-estado-estacion-CON_CONSUMO').props.onPress as () => void)();

    const inputConsumo = testRuntime.getByTestId('input-consumo-estacion-1');
    expect(inputConsumo.props.keyboardType).toBe('decimal-pad');
    (inputConsumo.props.onChangeText as (t: string) => void)('12,5');

    const inputRepuesto = testRuntime.getByTestId('input-repuesto-estacion-1');
    expect(inputRepuesto.props.keyboardType).toBe('decimal-pad');
    (inputRepuesto.props.onChangeText as (t: string) => void)('12,5');

    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();

    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].cantidadGramos).toBe(12.5);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].consumoGramos).toBe(12.5);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].repuestoGramos).toBe(12.5);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].cantidadReposicion).toBe(12.5);
  });

  it('al teclear "12," la coma no desaparece y se puede completar "12,5"; borrar deja el campo vacío', async () => {
    await prepararBorradorActivo();
    await llenarActaCompleta();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    irAlPaso(testRuntime, 6);

    const teclear = (t: string) =>
      (testRuntime.getByTestId('input-gramos-base-estacion-1').props.onChangeText as (t: string) => void)(t);
    const valor = () => testRuntime.getByTestId('input-gramos-base-estacion-1').props.value;

    teclear('1');
    teclear('12');
    teclear('12,');
    expect(valor()).toBe('12,');
    teclear('12,5');
    expect(valor()).toBe('12,5');
    teclear('');
    expect(valor()).toBe('');

    teclear('0,5');
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    expect(enDisco?.datosDrt?.planillaEstaciones[0].cantidadGramos).toBe(0.5);
  });

  describe('acta por pasos (Fase B)', () => {
    const textoProgreso = () => testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'));
    const pulsar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();

    it('empieza en el paso 1, muestra el progreso y recorre los pasos con Siguiente y Anterior', async () => {
      await prepararBorradorActivo();
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

      expect(textoProgreso()).toBe('Paso 1 de 9 · Datos generales');
      expect(testRuntime.queryByTestId('boton-paso-anterior')).toBeNull();
      expect(testRuntime.queryByTestId('input-cliente-razon-social')).not.toBeNull();
      expect(testRuntime.queryByTestId('chip-actividad-EVALUACION')).toBeNull();

      pulsar('boton-paso-siguiente');
      expect(textoProgreso()).toBe('Paso 2 de 9 · Actividad');
      expect(testRuntime.queryByTestId('chip-actividad-EVALUACION')).not.toBeNull();
      expect(testRuntime.queryByTestId('input-cliente-razon-social')).toBeNull();

      pulsar('boton-paso-anterior');
      expect(textoProgreso()).toBe('Paso 1 de 9 · Datos generales');

      const nombres = ['Datos generales', 'Actividad', 'Cebos', 'Trampas', 'Especies', 'Estaciones', 'Fotos de evidencia', 'Resultados y recomendaciones', 'Firmas y conformidad'];
      for (let n = 2; n <= 9; n++) {
        pulsar('boton-paso-siguiente');
        expect(textoProgreso()).toBe(`Paso ${n} de 9 · ${nombres[n - 1]}`);
      }
    });

    it('la lista de pasos deja saltar a cualquiera y dice el estado de cada uno', async () => {
      await prepararBorradorActivo();
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

      expect(testRuntime.queryByTestId('lista-pasos')).toBeNull();
      pulsar('progreso-pasos');
      expect(testRuntime.queryByTestId('lista-pasos')).not.toBeNull();
      const fila = (n: number) => testRuntime.getTextContent(testRuntime.getByTestId(`paso-fila-${n}`));
      expect(fila(1)).toContain('Faltan');
      expect(fila(4)).toContain('Trampas');
      expect(fila(4)).toContain('Sin revisar');
      expect(testRuntime.getByTestId('paso-fila-4').props.accessibilityState).toEqual({ selected: false });
      expect(testRuntime.getByTestId('paso-fila-1').props.accessibilityState).toEqual({ selected: true });

      pulsar('paso-fila-6');
      expect(textoProgreso()).toBe('Paso 6 de 9 · Estaciones');
      expect(testRuntime.queryByTestId('lista-pasos')).toBeNull();
      expect(testRuntime.queryByTestId('boton-agregar-estacion-1')).not.toBeNull();

      // Navegar nunca depende de que el paso anterior esté completo.
      irAlPaso(testRuntime, 9);
      expect(textoProgreso()).toBe('Paso 9 de 9 · Firmas y conformidad');
    });

    it('solo el último paso ofrece "Finalizar servicio"; antes hay "Siguiente"', async () => {
      await prepararBorradorActivo();
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

      irAlPaso(testRuntime, 8);
      expect(testRuntime.queryByTestId('boton-finalizar-drt')).toBeNull();
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).not.toBeNull();

      irAlPaso(testRuntime, 9);
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).toBeNull();
      const finalizar = testRuntime.getByTestId('boton-finalizar-drt');
      expect(finalizar.props.accessibilityLabel).toBe('Finalizar servicio');
      expect(testRuntime.queryByTestId('boton-guardar-borrador')).not.toBeNull();
    });

    it('al finalizar con datos pendientes lleva al paso del primero y "Ir al siguiente" pasa al paso con más pendientes', async () => {
      await prepararBorradorActivo();
      await llenarActaCompleta();
      const base = useBorradorStore.getState().borrador!.datosDrt!;
      await useBorradorStore.getState().actualizarDrt(
        { ...base, tipoTrampa: undefined },
        { usuarioId: TECNICO_UUID, servicioTipo: 'DESRATIZACION_DRT' },
      );
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

      irAlPaso(testRuntime, 9);
      await (testRuntime.getByTestId('boton-finalizar-drt').props.onPress as () => Promise<void>)();

      expect(textoProgreso()).toBe('Paso 4 de 9 · Trampas');
      expect(aviso()?.mensaje).toContain('(paso 4, Trampas)');
      expect(testRuntime.getByTestId('faltantes-seccion-4')).toBeDefined();
      expect(testRuntime.getByTestId('segmento-paso-4')).toBeDefined();

      // Los datos de conformidad del cliente faltan en el paso 9: "Ir al siguiente" lleva allí.
      pulsar('tira-faltantes');
      expect(textoProgreso()).toBe('Paso 9 de 9 · Firmas y conformidad');
      expect(testRuntime.getByTestId('faltantes-seccion-7')).toBeDefined();
    });

    it('al cambiar de paso lo escrito se conserva y el paso visitado queda como completo', async () => {
      await prepararBorradorActivo();
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

      pulsar('boton-paso-siguiente');
      (testRuntime.getByTestId('chip-actividad-INSTALACION').props.onPress as () => void)();
      pulsar('boton-paso-siguiente');
      pulsar('boton-paso-anterior');
      expect((testRuntime.getByTestId('chip-actividad-INSTALACION').props.accessibilityState as { selected: boolean }).selected).toBe(true);

      pulsar('progreso-pasos');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-2'))).toContain('Completo');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-3'))).toContain('Falta');
    });
  });

  describe('datos reutilizados del formulario general', () => {
    const formularioGeneral = (extra: { fecha: string; horaInicio: string }) =>
      ({
        servicioId: SERVICIO_UUID,
        clienteRazon: 'ALICORP S.A.A.',
        proyectoNombre: 'PLANTA_CALLAO',
        servicioEtiqueta: 'Desratización',
        observaciones: [],
        ...extra,
      }) as unknown as FormularioCampo;

    it('un acta nueva toma fecha y hora de inicio del formulario general del mismo servicio', async () => {
      await prepararBorradorActivo();
      await useBorradorStore
        .getState()
        .actualizarCampo(formularioGeneral({ fecha: '2026-11-20', horaInicio: '07:45' }), { usuarioId: TECNICO_UUID });
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosDrt?.fecha).toBe('2026-11-20');
      expect(enDisco?.datosDrt?.horaInicio).toBe('07:45');
      expect(enDisco?.datosDrt?.horaTermino).toBe('');
      expect(testRuntime.getTextContent()).toContain('07:45');
    });

    it('un acta existente con la hora de inicio vacía la completa, pero nunca pisa lo ya puesto', async () => {
      await prepararBorradorActivo();
      await llenarActaCompleta();
      const base = useBorradorStore.getState().borrador!.datosDrt!;
      await useBorradorStore.getState().actualizarDrt(
        { ...base, fecha: '2026-11-03', horaInicio: '' },
        { usuarioId: TECNICO_UUID, servicioTipo: 'DESRATIZACION_DRT' },
      );
      await useBorradorStore
        .getState()
        .actualizarCampo(formularioGeneral({ fecha: '2026-11-20', horaInicio: '07:45' }), { usuarioId: TECNICO_UUID });
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });

      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      let enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosDrt?.horaInicio).toBe('07:45');
      // La fecha del acta ya estaba puesta: se respeta.
      expect(enDisco?.datosDrt?.fecha).toBe('2026-11-03');

      // Con la hora ya puesta en el acta, el formulario general no la cambia.
      testRuntime.unmount();
      await useBorradorStore
        .getState()
        .actualizarCampo(formularioGeneral({ fecha: '2026-11-25', horaInicio: '06:00' }), { usuarioId: TECNICO_UUID });
      testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosDrt?.horaInicio).toBe('07:45');
      expect(enDisco?.datosDrt?.fecha).toBe('2026-11-03');
    });
  });

  it('"Continuar servicio" reabre el acta en el último paso visitado; un borrador sin el dato abre en el paso 1', async () => {
    await prepararBorradorActivo();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toContain('Paso 1 de');

    irAlPaso(testRuntime, 6);
    await flushMicrotasks();
    expect((await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID))?.pasoActual).toBe(6);

    // Se sale del formulario y se vuelve a entrar con el mismo borrador.
    testRuntime.unmount();
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toContain('Paso 6 de');

    // Tras cerrar la app se restaura desde disco con el mismo paso.
    testRuntime.unmount();
    const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
    useBorradorStore.getState().restaurarBorrador(enDisco);
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toContain('Paso 6 de');

    // Un borrador viejo (sin el dato) abre en el paso 1.
    testRuntime.unmount();
    useBorradorStore.getState().restaurarBorrador({ ...enDisco!, pasoActual: undefined });
    testRuntime.render(FormularioDrtScreen, { onVolver: vi.fn() });
    expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toContain('Paso 1 de');
  });
});
