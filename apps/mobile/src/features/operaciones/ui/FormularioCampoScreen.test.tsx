import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OperacionSyncSchema, type CatalogoTexto } from '@gafer/contracts';
import { flushMicrotasks, AlertButtonLike } from '../../../test-utils/rn-test-harness';
import { abrirListaPasos, irAPasoCampo, pasoAnterior, siguientePaso } from '../../../test-utils/pasos';
import { irAPasoCampoDrt } from '../../../test-utils/drt-pasos';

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
import { useSincronizacionStore } from '../model/use-sincronizacion-store';
import { esFirmaDataUriValida } from '../model/firma-svg';
import {
  aCerrarInspeccionPayload,
  INSUMOS_CATALOGO_SEMILLA,
  EQUIPOS_CATALOGO_SEMILLA,
  ConfigServicioBorrador,
} from '../model/formulario-campo';
import { crearFormularioCampo } from '../model/formulario-campo';
import { PreferenciasTecnicoRepository } from '../model/preferencias-tecnico.repository';
import { FIRMA_PNG_PRUEBA } from '../../../test-utils/firmas';
import { FormularioCampoScreen } from './FormularioCampoScreen';
import { useAvisoBreve } from '../../../shared/ui/AvisoBreve';

const aviso = () => useAvisoBreve.getState().aviso;

const TECNICO_UUID = '33333333-3333-4000-8000-000000000001';
const SERVICIO_UUID = 'd1111111-1111-4000-8000-000000000001';

async function prepararBorrador(opciones?: {
  servicioId?: string;
  servicioTipo?: string;
  configServicio?: ConfigServicioBorrador & { areaTratada?: string };
  numeroOrden?: string;
}) {
  await useBorradorStore.getState().iniciarBorrador(opciones?.servicioId ?? SERVICIO_UUID, {
    usuarioId: TECNICO_UUID,
    clienteRazonSocial: 'ALICORP S.A.A.',
    sedeNombre: 'PLANTA_CALLAO',
    numeroOrden: opciones?.numeroOrden ?? 'ORD-2026-001',
    servicioTipo: opciones?.servicioTipo ?? 'DESINSECTACION',
    configServicio: opciones?.configServicio,
  });
}

/** The form takes the opening time as the start; the end must be later than that. */
function pasarUnaHoraDeServicio() {
  vi.setSystemTime(new Date(Date.now() + 60 * 60 * 1000));
}

function llenarBloquesMinimosSinCertificado(insumoId: string) {
  // El insumo autorizado llega sin marcar.
  irAPasoCampo(testRuntime, 'insumos');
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
  // En DSS se requiere elegir el insecto objetivo en Detalle del servicio.
  (testRuntime.getByTestId('detalle-insectosObjetivo-Cucarachas').props.onPress as () => void)();
  // Las condiciones ambientales se abren desde Diagnóstico.
  irAPasoCampo(testRuntime, 'diagnostico');
  tocarCampo('toggle-detalles-diagnostico');
  (testRuntime.getByTestId('seccion-condiciones-cabecera').props.onPress as () => void)();
  (testRuntime.getByTestId('input-temperatura').props.onChangeText as (t: string) => void)('22');
  (testRuntime.getByTestId('input-humedad').props.onChangeText as (t: string) => void)('65');
  (testRuntime.getByTestId('input-viento').props.onChangeText as (t: string) => void)('10');
  (testRuntime.getByTestId('estado-general-Bueno').props.onPress as () => void)();
  (testRuntime.getByTestId('nivel-infestacion-Bajo').props.onPress as () => void)();
  irAPasoCampo(testRuntime, 'conformidad');
  (testRuntime.getByTestId('toggle-responsable-no-disponible').props.onPress as () => void)();
  firmarComo('tecnico');
}

/** Captura una firma real en el pad (técnico responsable o supervisor de campo) y la confirma. */
function firmarComo(quien: 'tecnico' | 'supervisor') {
  (testRuntime.getByTestId(`boton-firmar-${quien}`).props.onPress as () => void)();
  const lienzo = testRuntime.getByTestId('lienzo-firma');
  (lienzo.props.onPanResponderGrant as (e: unknown) => void)({ nativeEvent: { locationX: 20, locationY: 80 } });
  (lienzo.props.onPanResponderMove as (e: unknown) => void)({ nativeEvent: { locationX: 110, locationY: 45 } });
  (lienzo.props.onPanResponderMove as (e: unknown) => void)({ nativeEvent: { locationX: 210, locationY: 95 } });
  (lienzo.props.onPanResponderRelease as () => void)();
  (testRuntime.getByTestId('boton-confirmar-firma').props.onPress as () => void)();
}

function tocarCampo(testID: string) {
  (testRuntime.getByTestId(testID).props.onPress as () => void)();
}

describe('FormularioCampoScreen (F1, F2, F3, F4, F5, F6, F7, F8)', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 27, 9, 0));
    rnTools.reset();
    useAvisoBreve.getState().cerrar();
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useBorradorStore.setState({
      borrador: null,
      borradores: [],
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

  it.each([
    { areaTratada: ' Almacén y perímetro ', esperada: 'Almacén y perímetro' },
    { areaTratada: undefined, esperada: 'PLANTA_CALLAO' },
  ])('prellena el área atendida con $esperada y conserva la edición del técnico', async ({ areaTratada, esperada }) => {
    await prepararBorrador({ configServicio: { requiereCertificado: false, areaTratada } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    const campo = 'input-areas-atendidas';
    expect(testRuntime.getByTestId(campo).props.value).toBe(esperada);
    (testRuntime.getByTestId(campo).props.onChangeText as (t: string) => void)('Cocina');
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    testRuntime.unmount();
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    expect(testRuntime.getByTestId(campo).props.value).toBe('Cocina');
  });

  it.each([
    { areaTratada: undefined, esperada: 'Almacén' },
    { areaTratada: ' Cocina ', esperada: 'Cocina' },
  ])('muestra el aviso de última visita y deja el área editable ($esperada)', async ({ areaTratada, esperada }) => {
    await prepararBorrador({ configServicio: {
      tipoServicio: 'DSS',
      areaTratada,
      ultimaVisita: { fecha: '2026-10-03', areas: 'Almacén', metodos: ['Aspersión'], equipos: [] },
    } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    expect(testRuntime.queryByTestId('aviso-prellenado-ultima-visita')).not.toBeNull();
    expect(testRuntime.getTextContent()).toContain('Sugerido desde visita del sáb 3 oct 2026 (editable).');
    expect(testRuntime.getByTestId('input-areas-atendidas').props).toMatchObject({ value: esperada, editable: true });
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
    expect(testRuntime.getTextContent()).not.toMatch(/§|\bC1\d\b|SQLite|Durable/);
    // Celular: barra de una fila con el ícono de guardar y "Guardar"; el nombre accesible sigue siendo "Guardar borrador en el teléfono".
    expect(testRuntime.getTextContent()).toContain('Guardar');
    expect(testRuntime.getByTestId('boton-guardar-borrador').props.accessibilityLabel).toBe('Guardar borrador en el teléfono');
    // F4: servicio combinado DRT muestra 6 pasos sin certificado
    abrirListaPasos(testRuntime);
    expect(testRuntime.queryByTestId('paso-fila-6')).not.toBeNull();
    expect(testRuntime.queryByTestId('paso-fila-7')).toBeNull();

    // F5: el paso de Insumos incluye los equipos autorizados fuera de la semilla
    (testRuntime.getByTestId('paso-fila-3').props.onPress as () => void)();
    tocarCampo('boton-plegar-equipos');
    expect(testRuntime.queryByTestId(`equipo-toggle-${equipoExterno.id}`)).not.toBeNull();
    const textoEquipos = testRuntime.getTextContent();
    expect(textoEquipos).toContain('Termonebulizador Industrial Pro');
    expect(textoEquipos).toContain('EQ-ESP-999');

    // F5: el mismo paso muestra insumos y su dosis referencial
    const textoInsumos = testRuntime.getTextContent();
    expect(textoInsumos).toContain('DemoRaticida Bloque B');
    expect(textoInsumos).toContain('2 bloques (40 g) por punto crítico');
    expect(textoInsumos).toContain('DemoCiper 25 EC');
    expect(textoInsumos).toContain('15 ml por litro de agua');
    expect(testRuntime.queryByTestId('input-certificado-numero')).toBeNull();
  });

  it('ofrece solo los equipos autorizados del servicio (sin mezclar los de ejemplo)', async () => {
    await prepararBorrador({
      servicioTipo: 'DESINSECTACION Y DESRATIZACION',
      configServicio: { requiereCertificado: false, equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[4].id] },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn(), onAbrirPlanillaDrt: vi.fn() });
    abrirListaPasos(testRuntime);
    (testRuntime.getByTestId('paso-fila-3').props.onPress as () => void)();
    tocarCampo('boton-plegar-equipos');
    expect(testRuntime.queryByTestId(`equipo-toggle-${EQUIPOS_CATALOGO_SEMILLA[4].id}`)).not.toBeNull();
    expect(testRuntime.queryByTestId(`equipo-toggle-${EQUIPOS_CATALOGO_SEMILLA[0].id}`)).toBeNull();
    expect(testRuntime.queryByTestId('aviso-sin-equipos')).toBeNull();
  });

  it('muestra los equipos preasignados marcados y guarda la selección del checklist', async () => {
    const [primero, segundo] = EQUIPOS_CATALOGO_SEMILLA;
    await prepararBorrador({ configServicio: { requiereCertificado: false, equiposAutorizados: [primero.id, segundo.id] } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');
    expect(testRuntime.getTextContent()).toContain('Todos verificados (2/2) · Ver');
    expect(testRuntime.queryByTestId(`equipo-toggle-${primero.id}`)).toBeNull();
    tocarCampo('boton-plegar-equipos');
    const equipo = (id: string) => testRuntime.getByTestId(`equipo-toggle-${id}`);
    expect(equipo(primero.id).props.accessibilityRole).toBe('checkbox');
    expect(equipo(primero.id).props.accessibilityState).toMatchObject({ checked: true });
    expect(equipo(segundo.id).props.accessibilityState).toMatchObject({ checked: true });
    (equipo(primero.id).props.onPress as () => void)();
    expect(equipo(primero.id).props.accessibilityState).toMatchObject({ checked: false });
    expect(testRuntime.getTextContent()).toContain('1 de 2 equipos marcados');
    await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
    testRuntime.unmount();
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');
    expect(equipo(primero.id).props.accessibilityState).toMatchObject({ checked: false });
    (equipo(primero.id).props.onPress as () => void)();
    expect(equipo(primero.id).props.accessibilityState).toMatchObject({ checked: true });
  });

  it.each(['23:45', 'inválida'])('ofrece atajos de hora de término con hora de inicio %s', async (horaInicio) => {
    vi.setSystemTime(new Date(2026, 11, 27, 14, 20));
    const formularioInicial = {
      ...crearFormularioCampo({
        cliente: { razonSocial: 'Cliente' },
        sede: { nombre: 'Sede' },
        servicio: { id: SERVICIO_UUID, tipo: 'DESINSECTACION' },
      }),
      horaInicio,
    };
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn(), formularioInicial });
    irAPasoCampo(testRuntime, 'conformidad');

    const valor = () => testRuntime.getTextContent(testRuntime.getByTestId('selector-hora-fin-valor'));
    tocarCampo('selector-hora-fin-mas-1h');
    expect(valor()).toBe(horaInicio === '23:45' ? '23:59' : '15:20');
    tocarCampo('selector-hora-fin-ahora');
    expect(valor()).toBe('14:20');
    tocarCampo('selector-hora-fin-abrir');
    expect(valor()).toBe('00:00');
  });

  it('completa la hora vacía al ir a Firma y conserva una hora ya registrada', async () => {
    vi.setSystemTime(new Date(2026, 11, 27, 14, 20));
    await prepararBorrador();
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    irAPasoCampo(testRuntime, 'conformidad');
    const valor = () => testRuntime.getTextContent(testRuntime.getByTestId('selector-hora-fin-valor'));
    expect(valor()).toBe('14:20');

    vi.setSystemTime(new Date(2026, 11, 27, 15, 35));
    irAPasoCampo(testRuntime, 'personal');
    irAPasoCampo(testRuntime, 'conformidad');
    expect(valor()).toBe('14:20');
  });

  it('completa la hora al intentar finalizar un borrador reabierto directamente en Firma', async () => {
    vi.setSystemTime(new Date(2026, 11, 27, 14, 20));
    await prepararBorrador();
    await useBorradorStore.getState().guardarPasoActual(5, 'conformidad');
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    tocarCampo('boton-cerrar-inspeccion');
    irAPasoCampo(testRuntime, 'conformidad');
    expect(testRuntime.getTextContent(testRuntime.getByTestId('selector-hora-fin-valor'))).toBe('14:20');
  });

  it.each([true, false])('persiste el motivo de corrección y ofrece los pasos disponibles (DRT: %s)', async (esDrt) => {
    const observacionSupervisor = 'Revisar MAPA, lotes, FOTOS, firma y hallazgos.';
    await useBorradorStore.getState().reabrirParaCorreccion({
      servicioId: SERVICIO_UUID,
      usuarioId: TECNICO_UUID,
      inspeccionId: 'd1111111-1111-4000-8000-000000000002',
      configServicio: { tipoServicio: esDrt ? 'DRT' : 'DSS', observacionSupervisor },
    });
    useBorradorStore.setState({ borrador: null, borradores: [] });
    await useBorradorStore.getState().restaurarActivoDeUsuario(TECNICO_UUID);
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

    const aviso = () => testRuntime.getTextContent(testRuntime.getByTestId('aviso-observacion-supervisor'));
    expect(aviso()).toContain(observacionSupervisor);
    for (const [clave, titulo] of [
      ['fotos', 'Fotos de evidencia'],
      ['insumos', 'Insumos, equipos y método'],
      ['diagnostico', esDrt ? 'Resultados y diagnóstico' : 'Diagnóstico y hallazgos'],
      ['conformidad', 'Conformidad y firma'],
    ]) {
      tocarCampo(`observacion-ir-${clave}`);
      expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos'))).toContain(titulo);
      expect(aviso()).toContain(observacionSupervisor);
    }
    if (esDrt) {
      tocarCampo('observacion-ir-drt_estaciones');
      expect(testRuntime.queryByTestId('paso-recorrido')).not.toBeNull();
    } else {
      expect(testRuntime.queryByTestId('observacion-ir-drt_estaciones')).toBeNull();
    }
    tocarCampo('boton-plegar-observacion');
    expect(aviso()).not.toContain(observacionSupervisor);
    expect(testRuntime.queryByTestId('observacion-ir-fotos')).toBeNull();
    tocarCampo('boton-plegar-observacion');
    expect(aviso()).toContain(observacionSupervisor);
  });

  it('permite elegir el estado del insumo y compara la dosis con la referencia visible', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({ configServicio: {
      requiereCertificado: false, insumosAutorizados: [insumoId], dosisReferencial: { [insumoId]: '2,5 ml/L' },
    } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');
    const aplicado = `insumo-toggle-aplicado-${insumoId}`;
    const noAplicado = `insumo-toggle-no-aplicado-${insumoId}`;
    const dosis = `input-dosis-real-${insumoId}`;
    const referencia = 'Referencia del servicio: 2,5 ml/L';
    const aviso = 'La dosis ingresada es distinta de la de referencia.';
    const pulsar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();

    // D2a-8: el único insumo del servicio viene marcado «Aplicado».
    expect(testRuntime.getByTestId(aplicado).props.accessibilityState).toMatchObject({ checked: true });
    expect(testRuntime.getTextContent()).toContain('Si queda vacío se usará la referencia: 2,5 ml/L');
    const escribirDosis = (valor: string) => (testRuntime.getByTestId(dosis).props.onChangeText as (t: string) => void)(valor);
    escribirDosis('3 ml/L');
    expect(testRuntime.getTextContent()).toContain(aviso);
    escribirDosis('  2.5ML  / l ');
    expect(testRuntime.getTextContent()).not.toContain(aviso);
    pulsar(noAplicado);
    expect(testRuntime.queryByTestId(dosis)).toBeNull();
    expect(testRuntime.getTextContent()).toContain(referencia);
    pulsar(aplicado);
    expect(testRuntime.getByTestId(dosis).props.value).toBe('  2.5ML  / l ');
  });

  it('muestra el stock al marcar aplicado y actualiza el vencimiento al elegir un lote', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({ configServicio: {
      tipoServicio: 'DSS',
      insumosAutorizados: [{
        insumoId,
        lotesDisponibles: [
          { lote: 'LOTE-A', cantidadDisponible: 12, unidadMedida: 'L', fechaVencimiento: '2027-08-30' },
          { lote: 'LOTE-B', cantidadDisponible: 3, unidadMedida: 'L' },
        ],
      }],
    } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');

    const chipA = `lote-chip-${insumoId}-LOTE-A`;
    const chipB = `lote-chip-${insumoId}-LOTE-B`;
    const inputLote = `input-lote-${insumoId}`;
    const inputVencimiento = `input-vencimiento-${insumoId}-valor`;
    const vencimientoVisible = () => testRuntime.getTextContent(testRuntime.getByTestId(inputVencimiento));
    // El único insumo viene «Aplicado»; con dos lotes se propone el que vence primero, a la vista y editable.
    expect(testRuntime.getByTestId(chipA).props.accessibilityLabel).toBe('LOTE-A. Vence lun 30 ago 2027 · Saldo 12 L');
    expect(testRuntime.getByTestId(chipB).props.accessibilityLabel).toBe('LOTE-B. Sin vencimiento registrado · Saldo 3 L');
    expect(testRuntime.getByTestId(chipA).props.accessibilityState).toMatchObject({ selected: true });
    expect(testRuntime.getTextContent()).toContain('Vence primero');
    expect(testRuntime.queryByTestId(inputLote)).toBeNull();
    expect(vencimientoVisible()).toBe('lun 30 ago 2027');
    tocarCampo(chipB);
    expect(testRuntime.getByTestId(chipB).props.accessibilityState).toMatchObject({ selected: true });
    expect(vencimientoVisible()).toBe('Elegir fecha');
    tocarCampo(`lote-chip-${insumoId}-otro`);
    expect(testRuntime.getByTestId(inputLote).props.value).toBe('');
    (testRuntime.getByTestId(inputLote).props.onChangeText as (valor: string) => void)('LOTE-MANUAL');
    expect(testRuntime.getByTestId(inputLote).props.value).toBe('LOTE-MANUAL');
  });

  it('el área tratada (m²) llega del contrato y el cebo de la última visita se propone (§7.3, §8.2)', async () => {
    await prepararBorrador({
      servicioTipo: 'DRT',
      configServicio: {
        tipoServicio: 'DRT',
        requiereCertificado: false,
        areaTratarM2: 320,
        ultimaVisita: {
          fecha: '2026-11-03', metodos: [], equipos: [],
          cebo: { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L-PREVIO', vencimiento: '2027-01-31' },
        },
      },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    expect(testRuntime.getByTestId('input-area-tratada').props.value).toBe('320');
    expect(testRuntime.getByTestId('input-cebo-visita-lote').props.value).toBe('L-PREVIO');
    expect(testRuntime.getByTestId('chip-cebo-BLOQUE_10G').props.accessibilityState).toMatchObject({ selected: true });
  });

  it('con un solo insumo sin última visita, las zonas del insumo aplicado son las áreas atendidas (la sede)', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({ configServicio: { tipoServicio: 'DSS', insumosAutorizados: [insumoId] } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');
    expect(testRuntime.getByTestId(`input-zonas-${insumoId}`).props.value).toBe('PLANTA_CALLAO');
  });

  it('el vencimiento sale del lote del inventario (solo lectura) y avisa si el lote no existe (D2a-2, D2a-9)', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({ configServicio: {
      tipoServicio: 'DSS',
      insumosAutorizados: [{ insumoId, lotesDisponibles: [{ lote: 'L-07', cantidadDisponible: 3, unidadMedida: 'L', fechaVencimiento: '2027-06-30' }] }],
    } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');

    expect(testRuntime.getByTestId(`lote-chip-${insumoId}-L-07`).props.accessibilityState).toMatchObject({ selected: true });
    expect(testRuntime.getByTestId(`input-vencimiento-${insumoId}-abrir`).props.disabled).toBe(true);
    expect(testRuntime.getTextContent()).toContain('Vencimiento (del lote)');
    expect(testRuntime.queryByTestId(`aviso-lote-${insumoId}`)).toBeNull();
    expect(testRuntime.getTextContent(testRuntime.getByTestId(`ayuda-dosis-cantidad-${insumoId}`))).toContain(
      'Dosis = concentración preparada; Cantidad = total de producto usado en la visita.',
    );

    // La cantidad que supera el saldo se avisa, sin bloquear.
    (testRuntime.getByTestId(`input-cantidad-${insumoId}`).props.onChangeText as (t: string) => void)('3,5');
    expect(testRuntime.getTextContent(testRuntime.getByTestId(`aviso-lote-${insumoId}-saldo`))).toContain('supera el saldo');

    tocarCampo(`lote-chip-${insumoId}-otro`);
    (testRuntime.getByTestId(`input-lote-${insumoId}`).props.onChangeText as (t: string) => void)('L-07');
    expect(testRuntime.getByTestId(`input-vencimiento-${insumoId}-abrir`).props.disabled).toBe(true);
    (testRuntime.getByTestId(`input-lote-${insumoId}`).props.onChangeText as (t: string) => void)('L-079');
    expect(testRuntime.getTextContent(testRuntime.getByTestId(`aviso-lote-${insumoId}`))).toContain('no figura con stock');
    // El vencimiento del L-07 no se queda pegado a otro número de lote.
    expect(testRuntime.getTextContent(testRuntime.getByTestId(`input-vencimiento-${insumoId}-valor`))).toBe('Elegir fecha');
    expect(testRuntime.getByTestId(`input-vencimiento-${insumoId}-abrir`).props.disabled).toBe(false);
  });

  it('DRT: el lote único del inventario llena el cebo con su vencimiento de solo lectura; un lote ajeno se avisa (D2a-2)', async () => {
    await prepararBorrador({
      servicioTipo: 'DRT',
      configServicio: {
        tipoServicio: 'DRT',
        requiereCertificado: false,
        insumosAutorizados: [{
          insumoId: INSUMOS_CATALOGO_SEMILLA[1].id,
          nombreComercial: 'DemoRaticida Bloque B',
          principioActivo: 'Brodifacoum',
          unidadMedida: 'BLOQUE',
          lotesDisponibles: [{ lote: 'L-RAT', cantidadDisponible: 40, unidadMedida: 'BLOQUE', fechaVencimiento: '2027-09-30' }],
        }],
      },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    expect(testRuntime.getByTestId('cebo-lote-chip-L-RAT').props.accessibilityState).toMatchObject({ selected: true });
    expect(testRuntime.getByTestId('selector-cebo-visita-vencimiento-abrir').props.disabled).toBe(true);
    tocarCampo('cebo-lote-chip-otro');
    (testRuntime.getByTestId('input-cebo-visita-lote').props.onChangeText as (t: string) => void)('L-FALSO');
    expect(testRuntime.getTextContent(testRuntime.getByTestId('aviso-cebo-lote'))).toContain('no figura con stock');
  });

  it('D2b: «Sin aplicación en esta visita» desmarca los insumos y cumple el bloque sin inventar cantidades', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({ configServicio: { tipoServicio: 'DSS', insumosAutorizados: [insumoId] } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');
    const toggle = () => testRuntime.getByTestId('toggle-sin-aplicacion');
    expect(toggle().props.accessibilityState).toMatchObject({ checked: false });

    tocarCampo('toggle-sin-aplicacion');
    expect(toggle().props.accessibilityState).toMatchObject({ checked: true });
    expect(testRuntime.getByTestId(`insumo-toggle-no-aplicado-${insumoId}`).props.accessibilityState).toMatchObject({ checked: true });

    // Marcar un insumo como aplicado quita «Sin aplicación».
    tocarCampo(`insumo-toggle-aplicado-${insumoId}`);
    expect(toggle().props.accessibilityState).toMatchObject({ checked: false });
  });

  it('D2b: un monitoreo DRT sin reposición propone «Sin aplicación en esta visita»', async () => {
    await prepararBorrador({
      servicioTipo: 'DRT',
      configServicio: { tipoServicio: 'DRT', requiereCertificado: false, insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id] },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampoDrt(testRuntime, 'insumos');
    expect(testRuntime.getByTestId('toggle-sin-aplicacion').props.accessibilityState).toMatchObject({ checked: true });
    expect(testRuntime.getTextContent(testRuntime.getByTestId('ayuda-sin-aplicacion'))).toContain('No hubo reposición de cebo');
  });

  it('al marcar Aplicado sugiere como zonas las áreas atendidas del paso 1', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({ configServicio: { tipoServicio: 'DSS', insumosAutorizados: [insumoId] } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    (testRuntime.getByTestId('input-areas-atendidas').props.onChangeText as (t: string) => void)(' Cocina y almacén ');
    irAPasoCampo(testRuntime, 'insumos');
    tocarCampo(`insumo-toggle-aplicado-${insumoId}`);
    expect(testRuntime.getByTestId(`input-zonas-${insumoId}`).props.value).toBe('Cocina y almacén');
  });

  it.each(['LRA', 'LTG', 'LTS', 'LAM'] as const)('el paso 3 de %s agrupa el nivel de infestación opcional en los detalles', async (tipoServicio) => {
    await prepararBorrador({ configServicio: { tipoServicio, requiereCertificado: false } });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'diagnostico');

    const control = () => testRuntime.getByTestId('toggle-detalles-diagnostico');
    const detalles = () => testRuntime.getByTestId('detalles-diagnostico');
    expect(testRuntime.getTextContent(control())).toBe('Detalles adicionales (opcional)');
    expect(control().props.accessibilityState).toEqual({ expanded: false });
    expect(detalles().props.style).toMatchObject({ display: 'none' });
    expect(testRuntime.getTextContent()).toContain('Estado general del establecimiento (*)');
    expect(testRuntime.getTextContent()).toContain('Recomendaciones');

    tocarCampo('toggle-detalles-diagnostico');
    expect(control().props.accessibilityState).toEqual({ expanded: true });
    expect(detalles().props.style).not.toMatchObject({ display: 'none' });
    expect(testRuntime.getTextContent(detalles())).toContain('Nivel de infestación');
    expect(testRuntime.getTextContent(detalles())).not.toContain('Nivel de infestación (*)');
    tocarCampo('nivel-infestacion-Bajo');
    expect(testRuntime.getByTestId('nivel-infestacion-Bajo').props.accessibilityState).toMatchObject({ selected: true });
    tocarCampo('nivel-infestacion-Bajo');
    expect(testRuntime.getByTestId('nivel-infestacion-Bajo').props.accessibilityState).toMatchObject({ selected: false });
    tocarCampo('toggle-detalles-diagnostico');
    expect(control().props.accessibilityState).toEqual({ expanded: false });
    expect(detalles().props.style).toMatchObject({ display: 'none' });
  });

  it('normaliza equivalencias de dosis y ofrece un chip de un toque para usar la referencia', async () => {
    const insumoId = '22222222-2222-4000-8000-000000000002';
    await prepararBorrador({
      servicioTipo: 'DSS',
      configServicio: {
        tipoServicio: 'DSS',
        requiereCertificado: false,
        insumosAutorizados: [{
          insumoId,
          nombreComercial: 'Cipermax 25 EC',
          dosisReferencial: '10 ml por litro de agua',
        }],
      },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn(), onAbrirPlanillaDrt: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');
    tocarCampo(`insumo-toggle-aplicado-${insumoId}`);

    const inputDosis = `input-dosis-real-${insumoId}`;
    const chipRef = `dosis-ref-chip-${insumoId}`;
    tocarCampo(chipRef);
    expect(testRuntime.getByTestId(inputDosis).props.value).toBe('10 ml por litro de agua');
    expect(testRuntime.getTextContent()).not.toContain('La dosis ingresada es distinta de la de referencia.');

    (testRuntime.getByTestId(inputDosis).props.onChangeText as (v: string) => void)('10 ml/L');
    expect(testRuntime.getTextContent()).not.toContain('La dosis ingresada es distinta de la de referencia.');

    (testRuntime.getByTestId(inputDosis).props.onChangeText as (v: string) => void)('20 ml/L');
    expect(testRuntime.getTextContent()).toContain('La dosis ingresada es distinta de la de referencia.');
  });

  it('un servicio sin equipos autorizados avisa que se lo diga al supervisor y no ofrece equipos de ejemplo', async () => {
    await prepararBorrador({
      servicioTipo: 'DESINSECTACION Y DESRATIZACION',
      configServicio: { requiereCertificado: false, equiposAutorizados: [] },
    });
    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn(), onAbrirPlanillaDrt: vi.fn() });
    abrirListaPasos(testRuntime);
    (testRuntime.getByTestId('paso-fila-3').props.onPress as () => void)();
    expect(testRuntime.getTextContent()).toContain('Este servicio no tiene equipos autorizados. Avise a su supervisor.');
    for (const eq of EQUIPOS_CATALOGO_SEMILLA) {
      expect(testRuntime.queryByTestId(`equipo-toggle-${eq.id}`)).toBeNull();
    }
  });

  it('captura firma táctil real en FirmaPadModal y genera un SVG Base64 válido en vez de mockFirmaTrace (F7)', async () => {
    await prepararBorrador({ configServicio: { requiereCertificado: false } });

    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'conformidad');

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
    pasarUnaHoraDeServicio();
    expect(testRuntime.getByTestId('selector-fecha-servicio-valor')).toBeDefined();

    // Al finalizar con datos pendientes, vuelve al paso de insumos.
    irAPasoCampo(testRuntime, 'conformidad');
    (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
    await flushMicrotasks();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toBe(
      'Paso 2 de 5 · Insumos, equipos y método',
    );
    // El insumo viene «Aplicado» (D2a-8): lo que falta se marca junto a cada campo.
    expect(testRuntime.getTextContent()).toContain('Ingrese una cantidad mayor a 0.');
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
    pasarUnaHoraDeServicio();
    llenarBloquesMinimosSinCertificado(INSUMOS_CATALOGO_SEMILLA[1].id);

    // Cerrar ANTES de que venza el timer debounced de 1.5s
    (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);

    const botones = rnTools.alertMock.mock.calls[0][2] as AlertButtonLike[];
    const botonConfirmar = botones.find((b) => b.text === 'Finalizar servicio');
    expect(botonConfirmar?.onPress).toBeDefined();

    await botonConfirmar!.onPress!();
    await flushMicrotasks();

    // El éxito es un aviso breve (0.6) y la pantalla vuelve sola a la agenda.
    expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
    expect(aviso()?.mensaje).toMatch(/^Servicio finalizado/);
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

    expect(onVolver).toHaveBeenCalledTimes(3);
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
    irAPasoCampo(testRuntime, 'diagnostico');

    // Editar observación sin esperar los 1500 ms del autoguardado
    tocarCampo('toggle-detalles-diagnostico');
    (testRuntime.getByTestId('input-observaciones-libre').props.onChangeText as (t: string) => void)(
      'Cambio inmediato antes de salir',
    );

    // Pulsar botón atrás de hardware en Android
    rnTools.triggerHardwareBack();
    // La pantalla lee primero las preferencias del técnico en SQLite: el guardado espera detrás en la misma cola.
    await flushMicrotasks(40);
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
    pasarUnaHoraDeServicio();
    // Sin sesión no hay cargo ni DNI prellenados: se completan a mano en el paso 1.
    (testRuntime.getByTestId('integrante-0-cargo-Técnico').props.onPress as () => void)();
    (testRuntime.getByTestId('integrante-0-dni').props.onChangeText as (t: string) => void)('45678912');
    llenarBloquesMinimosSinCertificado(INSUMOS_CATALOGO_SEMILLA[1].id);

    (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();

    expect(rnTools.alertMock).not.toHaveBeenCalled();
    expect(aviso()?.mensaje).toMatch(/No se pudo identificar al técnico/);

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
    expect(textoPaso1).toContain('Guardar');
    expect(textoPaso1).toContain('Siguiente');
    expect(textoPaso1).not.toMatch(/§|C15|SQLite|Durable/);

    irAPasoCampo(testRuntime, 'conformidad');
    // Celular: el título va abreviado para caber en la fila de tres botones; la etiqueta accesible lo dice completo.
    const boton = testRuntime.getByTestId('boton-cerrar-inspeccion');
    expect(testRuntime.getTextContent(boton)).toContain('Finalizar');
    expect(boton.props.accessibilityLabel).toBe('Finalizar servicio');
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
    pasarUnaHoraDeServicio();

    // En Diagnóstico se puede plegar el detalle antes de intentar cerrar.
    irAPasoCampo(testRuntime, 'diagnostico');
    expect(testRuntime.queryByTestId('error-bloque-condiciones')).toBeNull();
    expect(testRuntime.getTextContent()).not.toContain('Falta la temperatura.');
    tocarCampo('toggle-detalles-diagnostico');
    (testRuntime.getByTestId('seccion-condiciones-cabecera').props.onPress as () => void)();
    (testRuntime.getByTestId('input-temperatura').props.onChangeText as (t: string) => void)('85');
    tocarCampo('toggle-detalles-diagnostico');
    expect(testRuntime.getByTestId('toggle-detalles-diagnostico').props.accessibilityState).toEqual({ expanded: false });

    irAPasoCampo(testRuntime, 'conformidad');
    tocarCampo('boton-cerrar-inspeccion');
    await flushMicrotasks();
    // Salta al primer bloque incompleto (paso 2: insumos), con el faltante junto al campo.
    expect(testRuntime.getTextContent()).toContain('Ingrese una cantidad mayor a 0.');

    // Al revisar Diagnóstico, se abren los detalles con una condición fuera de rango.
    irAPasoCampo(testRuntime, 'diagnostico');
    expect(testRuntime.getByTestId('toggle-detalles-diagnostico').props.accessibilityState).toEqual({ expanded: true });
    expect(testRuntime.getTextContent()).toContain('Debe estar entre -20 y 60 °C.');
    (testRuntime.getByTestId('input-temperatura').props.onChangeText as (t: string) => void)('22');
    expect(testRuntime.getTextContent()).not.toContain('Debe estar entre -20 y 60 °C.');

    // La tira inferior salta al siguiente paso con faltantes (no se queda pegada en el mismo paso).
    const tira = testRuntime.getByTestId('tira-faltantes');
    (tira.props.onPress as () => void)();
    await flushMicrotasks();
    // Debe saltar a otro paso pendiente (p. ej. paso 2 Insumos): el estado general sigue sin elegirse en el paso 3.
    expect(testRuntime.getTextContent()).not.toContain('Paso 3 de');

    // Al volver al paso 2, el error de insumos sigue hasta completar el insumo aplicado.
    irAPasoCampo(testRuntime, 'insumos');
    expect(testRuntime.getTextContent()).toContain('Ingrese una cantidad mayor a 0.');
    const idInsumo = INSUMOS_CATALOGO_SEMILLA[1].id;
    (testRuntime.getByTestId(`input-lote-${idInsumo}`).props.onChangeText as (t: string) => void)('L-01');
    (testRuntime.getByTestId(`input-vencimiento-${idInsumo}-abrir`).props.onPress as () => void)();
    (testRuntime.getByTestId(`input-cantidad-${idInsumo}`).props.onChangeText as (t: string) => void)('5');
    (testRuntime.getByTestId(`input-zonas-${idInsumo}`).props.onChangeText as (t: string) => void)('Planta');
    expect(testRuntime.getTextContent()).not.toContain('Ingrese una cantidad mayor a 0.');
    expect(testRuntime.getTextContent()).not.toContain('Falta el número de lote.');
  });

  it('muestra la previsualización real de la firma del cliente y permite volver a firmar', async () => {
    const base = crearFormularioCampo({
      cliente: { razonSocial: 'Cliente Demo' },
      sede: { nombre: 'Sede Demo' },
      servicio: { id: SERVICIO_UUID, tipo: 'DESINSECTACION', requiereCertificado: false },
      tecnicoNombre: 'Juan Perez',
      tecnicoId: TECNICO_UUID,
    });
    const firmaUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    testRuntime.render(FormularioCampoScreen, {
      onVolver: vi.fn(),
      formularioInicial: {
        ...base,
        firmanteNombre: 'Julio Valdivia',
        firmanteCargo: 'Jefe de Planta',
        firma: firmaUri,
      },
    });
    irAPasoCampo(testRuntime, 'conformidad');
    const preview = testRuntime.getByTestId('preview-firma-cliente');
    expect((preview.props.source as { uri: string }).uri).toBe(firmaUri);
    expect(testRuntime.queryByTestId('boton-volver-a-firmar')).not.toBeNull();
  });

  it('borrar la firma del cliente pide confirmación y solo la borra al confirmar', async () => {
    const base = crearFormularioCampo({
      cliente: { razonSocial: 'Cliente Demo' },
      sede: { nombre: 'Sede Demo' },
      servicio: { id: SERVICIO_UUID, tipo: 'DESINSECTACION', requiereCertificado: false },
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
    irAPasoCampo(testRuntime, 'conformidad');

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
    expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-4'))).toContain('Fotos de evidencia');
    expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-5'))).toContain('Conformidad y firma');
    (testRuntime.getByTestId('paso-fila-4').props.onPress as () => void)();

    // Capturar desde cámara y galería
    await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();
    await (testRuntime.getByTestId('boton-seleccionar-galeria').props.onPress as () => Promise<void>)();

    // Guardar borrador y verificar persistencia en borrador + files_local (sin REGISTRO_ARCHIVO hasta finalizar)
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
    // Las fotos del borrador no se registran ni se suben hasta finalizar la sección.
    expect(opsArchivo).toHaveLength(0);
    expect(archivosGuardados.map((a) => a.upload_status)).toEqual(['DRAFT', 'DRAFT']);

    // Tras la cámara se ofreció tomar otra con un aviso breve, sin modal (0.6).
    expect(aviso()?.mensaje).toMatch(/^Foto guardada/);
    expect(rnTools.alertMock).not.toHaveBeenCalled();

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

  it('muestra unidad fija del catálogo junto a Cantidad utilizada y oculta los 6 chips de unidad (DSS-2)', async () => {
    const insumoId = INSUMOS_CATALOGO_SEMILLA[0].id;
    await prepararBorrador({
      servicioTipo: 'DESINSECTACION',
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [insumoId],
      },
    });

    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');

    (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoId}`).props.onPress as () => void)();

    expect(testRuntime.queryByTestId(`selector-unidad-${insumoId}`)).toBeNull();
    expect(testRuntime.getTextContent(testRuntime.getByTestId(`unidad-fija-${insumoId}`))).toBe(
      INSUMOS_CATALOGO_SEMILLA[0].unidadMedida?.toLowerCase(),
    );
  });

  it('muestra selector de 6 unidades cuando el insumo no tiene unidad definida en catálogo', async () => {
    const insumoSinUnidadId = '99999999-9999-4999-8999-999999999999';
    await prepararBorrador({
      servicioTipo: 'DESINSECTACION',
      configServicio: {
        requiereCertificado: false,
        insumosAutorizados: [
          {
            insumoId: insumoSinUnidadId,
            nombreComercial: 'Insumo sin unidad',
            principioActivo: 'Activo',
            dosisReferencial: '10 ml/L',
            unidadMedida: '',
          },
        ],
      },
    });

    testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
    irAPasoCampo(testRuntime, 'insumos');

    (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoSinUnidadId}`).props.onPress as () => void)();

    const selectorUnidad = testRuntime.getByTestId(`selector-unidad-${insumoSinUnidadId}`);
    const selectorStyle = selectorUnidad.props.style as {
      flexDirection?: string;
      flexWrap?: string;
      gap?: number;
    };
    expect(selectorStyle.flexDirection).toBe('row');
    expect(selectorStyle.flexWrap).toBe('wrap');
    expect(selectorStyle.gap).toBe(TOKENS.esp.sm);

    const chipMl = testRuntime.getByTestId(`unidad-chip-${insumoSinUnidadId}-ml`);
    const chipStyles = Array.isArray(chipMl.props.style) ? chipMl.props.style : [chipMl.props.style];
    const minHeight = chipStyles.find(
      (s): s is { minHeight: number } => Boolean(s && typeof s === 'object' && 'minHeight' in s),
    )?.minHeight;
    expect(minHeight).toBeGreaterThanOrEqual(48);

    (chipMl.props.onPress as () => void)();
    const chipMlActualizado = testRuntime.getByTestId(`unidad-chip-${insumoSinUnidadId}-ml`);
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

    // Al marcar el insumo como aplicado, Vencimiento no ofrece el atajo "Hoy".
    irAPasoCampo(testRuntime, 'insumos');
    (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoId}`).props.onPress as () => void)();
    expect(testRuntime.queryByTestId(`input-vencimiento-${insumoId}-hoy`)).toBeNull();
    expect(testRuntime.queryByTestId(`input-vencimiento-${insumoId}-abrir`)).not.toBeNull();
  });

  describe('navegación por pasos', () => {
    const textoProgreso = () => testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'));

    it('recorre los pasos con Siguiente y Anterior, oculta Anterior en el paso 1; el certificado no agrega paso', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      expect(textoProgreso()).toBe('Paso 1 de 5 · Datos del servicio');
      expect(testRuntime.queryByTestId('boton-paso-anterior')).toBeNull();
      expect(testRuntime.queryByTestId('selector-fecha-servicio-valor')).not.toBeNull();

      const nombres = [
        'Datos del servicio',
        'Insumos, equipos y método',
        'Diagnóstico y hallazgos',
        'Fotos de evidencia',
        'Conformidad y firma',
      ];
      for (let n = 2; n <= 5; n++) {
        siguientePaso(testRuntime);
        expect(textoProgreso()).toBe(`Paso ${n} de 5 · ${nombres[n - 1]}`);
        expect(testRuntime.queryByTestId('boton-paso-anterior')).not.toBeNull();
      }

      pasoAnterior(testRuntime);
      expect(textoProgreso()).toBe('Paso 4 de 5 · Fotos de evidencia');

      // Con certificado siguen siendo 5 pasos: el número lo asigna el servidor (requisito 19), no se escribe en campo.
      testRuntime.unmount();
      await prepararBorrador({
        servicioId: 'd2222222-2222-4000-8000-000000000002',
        configServicio: { requiereCertificado: true },
      });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      expect(textoProgreso()).toBe('Paso 1 de 5 · Datos del servicio');
      irAPasoCampo(testRuntime, 'conformidad');
      expect(textoProgreso()).toBe('Paso 5 de 5 · Conformidad y firma');
      expect(testRuntime.queryByTestId('input-certificado-numero')).toBeNull();
      expect(testRuntime.queryByTestId('boton-cerrar-inspeccion')).not.toBeNull();
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).toBeNull();
    });

    it('Conformidad y firma pregunta "¿Se entregó el certificado?" con Sí/No solo si el servicio emite certificado', async () => {
      await prepararBorrador({
        servicioId: 'd3333333-3333-4000-8000-000000000003',
        configServicio: { requiereCertificado: true },
      });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampo(testRuntime, 'conformidad');
      expect(textoProgreso()).toBe('Paso 5 de 5 · Conformidad y firma');
      expect(testRuntime.queryByTestId('certificado-entregado')).not.toBeNull();
      expect(testRuntime.getByTestId('certificado-entregado-si').props.accessibilityState).toMatchObject({ selected: false });
      expect(testRuntime.getByTestId('certificado-entregado-no').props.accessibilityState).toMatchObject({ selected: false });
      (testRuntime.getByTestId('certificado-entregado-no').props.onPress as () => void)();
      expect(testRuntime.getByTestId('certificado-entregado-no').props.accessibilityState).toMatchObject({ selected: true });
      expect(testRuntime.getByTestId('certificado-entregado-si').props.accessibilityState).toMatchObject({ selected: false });

      testRuntime.unmount();
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('certificado-entregado')).toBeNull();
    });

    it('pide áreas atendidas en Datos del servicio y observaciones del cliente en Conformidad (requisitos 5-7 y 15)', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      (testRuntime.getByTestId('input-areas-atendidas').props.onChangeText as (t: string) => void)('Almacén y cocina');
      expect(testRuntime.getByTestId('input-areas-atendidas').props.value).toBe('Almacén y cocina');

      irAPasoCampo(testRuntime, 'conformidad');
      (testRuntime.getByTestId('input-observaciones-cliente').props.onChangeText as (t: string) => void)('Conforme');
      expect(testRuntime.getByTestId('input-observaciones-cliente').props.value).toBe('Conforme');
    });

    it('solo el último paso muestra "Finalizar servicio" y Guardar borrador confirma en línea', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      irAPasoCampo(testRuntime, 'fotos');
      expect(testRuntime.queryByTestId('boton-cerrar-inspeccion')).toBeNull();
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).not.toBeNull();

      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('boton-paso-siguiente')).toBeNull();
      expect(testRuntime.queryByTestId('boton-cerrar-inspeccion')).not.toBeNull();

      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      expect(testRuntime.queryByTestId('confirmacion-borrador-guardado')).not.toBeNull();
      expect(
        testRuntime.getTextContent(testRuntime.getByTestId('confirmacion-borrador-guardado')),
      ).toContain('Borrador guardado');
      await vi.advanceTimersByTimeAsync(4000);
      expect(testRuntime.queryByTestId('confirmacion-borrador-guardado')).toBeNull();
    });

    it('abre Fotos de evidencia desde el atajo del paso de insumos', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampo(testRuntime, 'insumos');
      const atajo = testRuntime.getByTestId('boton-atajo-foto');
      expect(testRuntime.getTextContent(atajo)).toBe('+ Foto');
      (atajo.props.onPress as () => void)();
      expect(textoProgreso()).toBe('Paso 4 de 5 · Fotos de evidencia');
      expect(testRuntime.queryByTestId('boton-capturar-camara')).not.toBeNull();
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
      pasarUnaHoraDeServicio();

      // Completar insumos y dejar Diagnóstico vacío antes de finalizar.
      irAPasoCampo(testRuntime, 'insumos');
      (testRuntime.getByTestId(`insumo-toggle-aplicado-${insumoId}`).props.onPress as () => void)();
      (testRuntime.getByTestId(`input-lote-${insumoId}`).props.onChangeText as (t: string) => void)('L-1');
      (testRuntime.getByTestId(`input-vencimiento-${insumoId}-abrir`).props.onPress as () => void)();
      (testRuntime.getByTestId(`input-cantidad-${insumoId}`).props.onChangeText as (t: string) => void)('5');
      (testRuntime.getByTestId(`input-zonas-${insumoId}`).props.onChangeText as (t: string) => void)('Nave 1');

      // Completar el detalle del servicio en el mismo paso.
      (testRuntime.getByTestId('detalle-insectosObjetivo-Cucarachas').props.onPress as () => void)();

      irAPasoCampo(testRuntime, 'conformidad');
      (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
      await flushMicrotasks();
  
      expect(textoProgreso()).toBe('Paso 3 de 5 · Diagnóstico y hallazgos');
      expect(testRuntime.queryByTestId('error-bloque-condiciones')).toBeNull();
      expect(testRuntime.queryByTestId('tira-faltantes')).not.toBeNull();

      abrirListaPasos(testRuntime);
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-2'))).toContain('Completo');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-3'))).toContain('Falta 1 dato');
    });

    it('DSS: el detalle del servicio vive junto a Insumos, Equipos y Métodos y se completa con chips y listas repetibles', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      irAPasoCampo(testRuntime, 'insumos');
      expect(testRuntime.queryByTestId('seccion-detalle-servicio')).not.toBeNull();
      expect(testRuntime.queryByTestId('detalle-servicio-DSS')).not.toBeNull();

      // Cerrar sin completar: el faltante del detalle se cuenta junto al de insumos y marca el insecto objetivo.
      irAPasoCampo(testRuntime, 'conformidad');
      (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
      await flushMicrotasks();
      irAPasoCampo(testRuntime, 'insumos');
      expect(textoProgreso()).toBe('Paso 2 de 5 · Insumos, equipos y método');
      // Sin insumos asignados se muestra aviso y no bloquea el cierre: solo falta el insecto objetivo.
      expect(testRuntime.queryByTestId('aviso-sin-insumos-autorizados')).not.toBeNull();
      abrirListaPasos(testRuntime);
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-2'))).toContain('Falta 1 dato');
      (testRuntime.getByTestId('paso-fila-2').props.onPress as () => void)();
      expect(testRuntime.getTextContent()).toContain('Elija al menos un insecto objetivo.');

      (testRuntime.getByTestId('detalle-insectosObjetivo-Hormigas').props.onPress as () => void)();
      expect(testRuntime.getTextContent()).not.toContain('Elija al menos un insecto objetivo.');

      // Lista repetible de trampas de luz: inicia plegada cuando está vacía; al abrirla permite agregar, editar y quitar.
      expect(testRuntime.queryByTestId('detalle-trampasLuz-agregar')).toBeNull();
      (testRuntime.getByTestId('detalle-toggle-dispositivos').props.onPress as () => void)();
      (testRuntime.getByTestId('detalle-trampasLuz-agregar').props.onPress as () => void)();
      (testRuntime.getByTestId('detalle-trampasLuz-codigo-0').props.onChangeText as (t: string) => void)('TL-01');
      (testRuntime.getByTestId('detalle-trampasLuz-estado-0-Instalada').props.onPress as () => void)();
      expect(testRuntime.getByTestId('detalle-trampasLuz-codigo-0').props.value).toBe('TL-01');
      (testRuntime.getByTestId('detalle-trampasLuz-quitar-0').props.onPress as () => void)();
      expect(testRuntime.queryByTestId('detalle-trampasLuz-item-0')).toBeNull();
    });

    it('DRT no muestra el detalle del servicio', async () => {
      await prepararBorrador({
        servicioTipo: 'DESRATIZACION',
        configServicio: { tipoServicio: 'DRT', requiereCertificado: false },
      });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampoDrt(testRuntime, 'insumos');
      expect(testRuntime.queryByTestId('seccion-detalle-servicio')).toBeNull();
    });
  });

  describe('flujo unificado DRT (6 pasos, una sola firma y un solo Finalizar servicio)', () => {
    const textoProgreso = () =>
      testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'));

    it('al continuar un borrador DRT (sin proyectoId desde la agenda) el paso Estaciones conserva el selector Lista | Plano', async () => {
      const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      await prepararBorrador({
        servicioTipo: 'DESRATIZACION',
        configServicio: { tipoServicio: 'DRT', requiereCertificado: false, proyectoId: PROYECTO },
      });
      const depsMapa = {
        api: {} as never,
        token: 'token-test',
        planosLocales: { crear: vi.fn(), listarPorProyecto: vi.fn().mockResolvedValue([]) },
        cacheMapa: { guardar: vi.fn(), obtener: vi.fn().mockResolvedValue(null) },
        fs: new MemoryFilesystemAdapter(),
        capturador: { capturar: vi.fn() },
      };
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn(), depsMapa });
      irAPasoCampoDrt(testRuntime, 'drt_estaciones');
      expect(testRuntime.queryByTestId('barra-recorrido')).not.toBeNull();
      // El recorrido va en un contenedor de alto fijo (no en el ScrollView del formulario): el plano no compite con
      // el scroll y la barra de pasos y la barra Anterior/Siguiente siguen a la vista.
      const paso = testRuntime.getByTestId('paso-recorrido');
      const dentro = (n: { children: Array<unknown> }): Array<{ type: string; props: Record<string, unknown>; children: Array<unknown> }> =>
        n.children.flatMap((c) => (typeof c === 'string' ? [] : [c as never, ...dentro(c as never)]));
      expect(dentro(paso as never).some((n) => n.props.testID === 'mapa-visor' || n.props.testID === 'recorrido-estaciones')).toBe(true);
      expect(testRuntime.queryByTestId('progreso-pasos-texto')).not.toBeNull();
      expect(depsMapa.planosLocales.listarPorProyecto).toHaveBeenCalledWith(PROYECTO);
    });

    it('abre Fotos de evidencia desde insumos (drt_estaciones ya no muestra cabecera con + Foto)', async () => {
      await prepararBorrador({ servicioTipo: 'DESRATIZACION', configServicio: { tipoServicio: 'DRT', requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampoDrt(testRuntime, 'drt_estaciones');
      expect(testRuntime.queryByTestId('boton-atajo-foto')).toBeNull();
      irAPasoCampoDrt(testRuntime, 'insumos');
      (testRuntime.getByTestId('boton-atajo-foto').props.onPress as () => void)();
      expect(textoProgreso()).toBe('Paso 5 de 6 · Fotos de evidencia');
      expect(testRuntime.queryByTestId('boton-capturar-camara')).not.toBeNull();
    });

    it('tras una pasada de sincronización relee los planos locales (el aviso "pendiente de subir" se actualiza)', async () => {
      const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      await prepararBorrador({
        servicioTipo: 'DESRATIZACION',
        configServicio: { tipoServicio: 'DRT', requiereCertificado: false, proyectoId: PROYECTO },
      });
      const listarPorProyecto = vi.fn().mockResolvedValue([]);
      const depsMapa = {
        api: {} as never,
        token: 'token-test',
        planosLocales: { crear: vi.fn(), listarPorProyecto },
        cacheMapa: { guardar: vi.fn(), obtener: vi.fn().mockResolvedValue(null) },
        fs: new MemoryFilesystemAdapter(),
        capturador: { capturar: vi.fn() },
      };
      useSincronizacionStore.setState({ ultimaPasada: null });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn(), depsMapa });
      await flushMicrotasks();
      const antes = listarPorProyecto.mock.calls.length;
      useSincronizacionStore.setState({ ultimaPasada: new Date().toISOString() });
      await flushMicrotasks();
      expect(listarPorProyecto.mock.calls.length).toBeGreaterThan(antes);
    });

    it('muestra 6 pasos en DRT con área tratada y cebo en Datos, y 5 pasos en servicios generales', async () => {
      await prepararBorrador({
        servicioTipo: 'DESRATIZACION',
        configServicio: { requiereCertificado: false },
      });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      expect(textoProgreso()).toBe('Paso 1 de 6 · Datos y cebo');
      expect(testRuntime.queryByTestId('input-area-tratada')).not.toBeNull();
      // La Actividad se elige en el paso 1 y el selector "Tipo de visita" ya no existe.
      expect(testRuntime.queryByTestId('chip-actividad-INSTALACION')).not.toBeNull();
      expect(testRuntime.queryByTestId('input-cebo-visita-lote')).not.toBeNull();
      expect(testRuntime.queryByTestId('chip-primera-visita-true')).toBeNull();

      abrirListaPasos(testRuntime);
      const titulos = [
        'Datos y cebo',
        'Estaciones',
        'Insumos, equipos y método',
        'Resultados y diagnóstico',
        'Fotos de evidencia',
        'Conformidad y firma',
      ];
      titulos.forEach((titulo, i) => {
        expect(testRuntime.getTextContent(testRuntime.getByTestId(`paso-fila-${i + 1}`))).toContain(titulo);
      });
      expect(testRuntime.queryByTestId('paso-fila-7')).toBeNull();

      testRuntime.unmount();
      await prepararBorrador({
        servicioId: 'd3333333-3333-4000-8000-000000000003',
        servicioTipo: 'DESINSECTACION',
        configServicio: { requiereCertificado: false },
      });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      expect(textoProgreso()).toBe('Paso 1 de 5 · Datos del servicio');
      expect(testRuntime.queryByTestId('input-area-tratada')).toBeNull();
      expect(testRuntime.queryByTestId('chip-actividad-INSTALACION')).toBeNull();
      abrirListaPasos(testRuntime);
      expect(testRuntime.queryByTestId('paso-fila-6')).toBeNull();
      expect(testRuntime.getTextContent(testRuntime.getByTestId('paso-fila-3'))).toContain('Diagnóstico y hallazgos');
    });

    it('una sola firma y una sola galería de fotos llenan formulario y acta sin duplicar archivos, y Paso 1 espeja los datos generales del acta', async () => {
      await prepararBorrador({
        servicioTipo: 'DESRATIZACION',
        configServicio: {
          requiereCertificado: false,
          insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id],
          equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
        },
      });
      const fs = new MemoryFilesystemAdapter();
      const archivosRepo = new ArchivosLocalRepository(undefined, fs);
      const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
      const capturadorFotos: CapturadorFotosPort = {
        capturarDesdeCamara: vi.fn(async () => ({
          uri: 'file:///camera/drt_unificada.jpg',
          nombre: 'drt_unificada.jpg',
          mimeType: 'image/jpeg',
          buffer: jpeg,
        })),
        seleccionarDeGaleria: vi.fn(async () => null),
      };

      testRuntime.render(FormularioCampoScreen, {
        onVolver: vi.fn(),
        archivosRepo,
        capturadorFotos,
      });

      // Paso 1: Área tratada (m²)
      (testRuntime.getByTestId('input-area-tratada').props.onChangeText as (t: string) => void)(
        '1250',
      );

      // Una sola foto de evidencia
      irAPasoCampoDrt(testRuntime, 'fotos');
      await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();

      // Una sola firma del cliente
      irAPasoCampoDrt(testRuntime, 'conformidad');
      (testRuntime.getByTestId('input-firmante-nombre').props.onChangeText as (t: string) => void)(
        'Rosa Mendoza',
      );
      (testRuntime.getByTestId('input-firmante-cargo').props.onChangeText as (t: string) => void)(
        'Supervisora de Calidad',
      );
      (testRuntime.getByTestId('boton-firmar-cliente').props.onPress as () => void)();
      const lienzo = testRuntime.getByTestId('lienzo-firma');
      (lienzo.props.onPanResponderGrant as (e: unknown) => void)({
        nativeEvent: { locationX: 15, locationY: 60 },
      });
      (lienzo.props.onPanResponderMove as (e: unknown) => void)({
        nativeEvent: { locationX: 140, locationY: 30 },
      });
      (lienzo.props.onPanResponderRelease as () => void)();
      (testRuntime.getByTestId('boton-confirmar-firma').props.onPress as () => void)();
      await flushMicrotasks(20);

      // Guardar borrador y verificar ambos modelos en SQLite
      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      const enDisco = await new BorradorRepository().obtenerPorServicioId(
        SERVICIO_UUID,
        TECNICO_UUID,
      );

      // Datos generales espejados desde Paso 1
      expect(enDisco?.datosDrt?.clienteRazonSocial).toBe('ALICORP S.A.A.');
      expect(enDisco?.datosDrt?.sedeDireccion).toBe('PLANTA_CALLAO');
      expect(enDisco?.datosDrt?.fecha).toBe(enDisco?.datosCampo?.fecha);
      expect(enDisco?.datosDrt?.horaInicio).toBe(enDisco?.datosCampo?.horaInicio);
      expect(enDisco?.datosDrt?.areaTratadaM2).toBe(1250);

      // Fotos compartidas: referenciadas en ambos, pero 1 solo archivo en files_local y 1 solo REGISTRO_ARCHIVO
      expect(enDisco?.datosCampo?.fotos).toHaveLength(1);
      expect(enDisco?.datosDrt?.fotos).toHaveLength(1);
      expect(enDisco?.datosDrt?.fotos[0].id).toBe(enDisco?.datosCampo?.fotos[0].id);
      expect(await archivosRepo.listarPorInspeccion(SERVICIO_UUID, 'PHOTO')).toHaveLength(1);

      // Firma compartida: 1 firma en ambos + 1 archivo SIGNATURE en files_local
      expect(esFirmaDataUriValida(enDisco?.datosCampo?.firma)).toBe(true);
      expect(enDisco?.datosDrt?.firmas.clienteConformidadNombre).toBe('Rosa Mendoza');
      expect(enDisco?.datosDrt?.firmas.clienteConformidadCargo).toBe('Supervisora de Calidad');
      expect(enDisco?.datosDrt?.firmas.personalResponsableNombre).toBe('Juan Perez');
      expect(enDisco?.datosDrt?.firmas.firmaArchivoId).toBeTruthy();
      expect(await archivosRepo.listarPorInspeccion(SERVICIO_UUID, 'SIGNATURE')).toHaveLength(1);
    });

    it('Finalizar servicio valida ambos formularios, navega al paso DRT faltante y al completar encola estaciones, DRT y campo en orden', async () => {
      const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
      const base = crearFormularioCampo({
        cliente: { razonSocial: 'ALICORP S.A.A.' },
        sede: { nombre: 'PLANTA_CALLAO' },
        servicio: {
          id: SERVICIO_UUID,
          tipo: 'DESRATIZACION',
          tipoServicio: 'DRT',
          requiereCertificado: false,
          insumosAutorizados: [insumoId],
          equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
        },
        fecha: '2026-04-15',
        horaInicio: '08:00',
        horaFin: '09:30',
        tecnicoNombre: 'Juan Perez',
        tecnicoId: TECNICO_UUID,
        personalPorDefecto: { cargo: 'Técnico', dni: '12345678' },
      });
      await prepararBorrador({
        servicioTipo: 'DESRATIZACION',
        configServicio: {
          tipoServicio: 'DRT',
          requiereCertificado: false,
          insumosAutorizados: [insumoId],
          equiposAutorizados: [EQUIPOS_CATALOGO_SEMILLA[0].id],
        },
      });
      await useBorradorStore.getState().actualizarCampo(
        {
          ...base,
          insumos: base.insumos.map((i) => ({
            ...i,
            aplicado: true,
            lote: 'L-100',
            vencimiento: '2027-06-15',
            cantidad: '10',
            zonas: 'Perímetro',
          })),
          temperatura: '22',
          humedad: '60',
          viento: '8',
          estadoGeneral: 'Bueno',
          nivelInfestacion: 'Bajo',
          responsableNoDisponible: true,
          firmaTecnico: FIRMA_PNG_PRUEBA,
        },
        { usuarioId: TECNICO_UUID },
      );

      const onVolver = vi.fn();
      testRuntime.render(FormularioCampoScreen, { onVolver });

      // Llenar Área tratada en Paso 1, pero dejar Actividad y Cebo de la visita vacíos y pulsar Finalizar en Conformidad
      (testRuntime.getByTestId('input-area-tratada').props.onChangeText as (t: string) => void)(
        '800',
      );
      irAPasoCampoDrt(testRuntime, 'conformidad');
      (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
      await flushMicrotasks();

      // Debe saltar al Paso 1 (la Actividad se elige en Datos del servicio) sin abrir Alert ni duplicar aviso superior
      expect(textoProgreso()).toBe('Paso 1 de 6 · Datos y cebo');
      expect(testRuntime.queryByTestId('faltantes-paso-personal')).toBeNull();
      expect(testRuntime.queryByTestId('tira-faltantes')).not.toBeNull();
      expect(rnTools.alertMock).not.toHaveBeenCalled();

      // Completar Actividad. El cebo pendiente vuelve al mismo paso.
      (testRuntime.getByTestId('chip-actividad-MONITOREO').props.onPress as () => void)();

      irAPasoCampoDrt(testRuntime, 'conformidad');
      (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
      await flushMicrotasks();
      expect(textoProgreso()).toBe('Paso 1 de 6 · Datos y cebo');

      (testRuntime.getByTestId('chip-cebo-BLOQUE_10G').props.onPress as () => void)();
      (testRuntime.getByTestId('input-cebo-visita-gramos').props.onChangeText as (t: string) => void)('20');
      (testRuntime.getByTestId('input-cebo-visita-lote').props.onChangeText as (t: string) => void)('L-VIS-1');
      (testRuntime.getByTestId('selector-cebo-visita-vencimiento-abrir').props.onPress as () => void)();

      // Con el cebo completo, el primer faltante está en Estaciones.
      irAPasoCampoDrt(testRuntime, 'conformidad');
      (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
      await flushMicrotasks();
      expect(textoProgreso()).toBe('Paso 2 de 6 · Estaciones');

      // La estación nueva hereda el cebo de la visita; solo se pide el estado físico
      (testRuntime.getByTestId('boton-agregar-estacion').props.onPress as () => void)();
      // El cebo de la visita vive en "Más" del panel de la estación.
      (testRuntime.getByTestId('boton-mas-estacion').props.onPress as () => void)();
      expect(testRuntime.queryByTestId('cebo-visita-estacion-1')).not.toBeNull();
      expect(testRuntime.getTextContent(testRuntime.getByTestId('cebo-visita-estacion-1'))).toContain(
        // Etiqueta del catálogo "Tipos de cebo" (la misma que imprime el informe).
        'Bloque de 10 g · 20 g · Lote L-VIS-1',
      );
      expect(testRuntime.queryByTestId('boton-replicar-cebo')).toBeNull();
      (
        testRuntime.getByTestId('chip-estado-fisico-estacion-1-BUENAS_CONDICIONES').props
          .onPress as () => void
      )();

      // DRT-7 preselecciona tipoTrampa='NINGUNA' desde la estación de cebo: vamos a Paso 4 para verificarlo.
      irAPasoCampoDrt(testRuntime, 'diagnostico');
      expect(testRuntime.getByTestId('chip-trampa-NINGUNA').props.accessibilityState).toMatchObject({ selected: true });

      // Los totales se calcularon desde la estación: 1 cebo instalado, ninguna trampa
      expect(testRuntime.getTextContent(testRuntime.getByTestId('resumen-resultados-drt'))).toContain('1');
      (testRuntime.getByTestId('btn-ajustar-resultados-drt').props.onPress as () => void)();
      expect(testRuntime.getTextContent(testRuntime.getByTestId('origen-cebosInstalados'))).toBe('Calculado');

      // Ahora Finalizar servicio debe abrir confirmación y encolar en orden
      irAPasoCampoDrt(testRuntime, 'conformidad');
      (testRuntime.getByTestId('boton-cerrar-inspeccion').props.onPress as () => void)();
      await flushMicrotasks();
      expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
      const botones = rnTools.alertMock.mock.calls[0][2] as AlertButtonLike[];
      await botones.find((b) => b.text === 'Finalizar servicio')!.onPress!();
      await flushMicrotasks();

      expect(useBorradorStore.getState().borrador).toBeNull();
      const outbox = new OutboxQueue();
      await outbox.inicializar();
      const tipos = outbox
        .obtenerPendientes()
        .sort((a, b) => (a.aggregateSeq ?? 0) - (b.aggregateSeq ?? 0))
        .map((r) => r.operacion.tipo);
      expect(tipos).toEqual([
        'REGISTRO_ESTACION',
        'REGISTRO_SERVICIO_DRT',
        'REGISTRO_SERVICIO_CAMPO',
      ]);
    });

    describe('Actividad, cebo de la visita y resultados', () => {
      async function abrirDrt() {
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', requiereCertificado: false },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      }
      async function guardarYLeer() {
        await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
        return new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      }
      const escribir = (id: string, t: string) =>
        (testRuntime.getByTestId(id).props.onChangeText as (t: string) => void)(t);
      const tocar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
      const estadoChip = (id: string) => testRuntime.getByTestId(id).props.accessibilityState;

      it('la Actividad del paso 1 deriva primeraVisita: Instalación es primera visita; las demás no', async () => {
        await abrirDrt();
        expect(estadoChip('chip-actividad-MONITOREO')).toMatchObject({ selected: false });
        tocar('chip-actividad-INSTALACION');
        let enDisco = await guardarYLeer();
        expect(enDisco?.datosDrt?.actividad).toBe('INSTALACION');
        expect(enDisco?.datosDrt?.primeraVisita).toBe(true);

        tocar('chip-actividad-EVALUACION');
        enDisco = await guardarYLeer();
        expect(enDisco?.datosDrt?.actividad).toBe('EVALUACION');
        expect(enDisco?.datosDrt?.primeraVisita).toBe(false);

        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        expect(testRuntime.queryByTestId('chip-primera-visita-true')).toBeNull();
        expect(testRuntime.queryByTestId('chip-primera-visita-false')).toBeNull();
      });

      it('sugiere Monitoreo cuando hay historial y conserva la actividad elegida por el técnico', async () => {
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: {
            tipoServicio: 'DRT',
            ultimaVisita: { fecha: '2026-10-03', areas: 'Almacén', metodos: [], equipos: [] },
          },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        expect(estadoChip('chip-actividad-MONITOREO')).toMatchObject({ selected: true });
        tocar('chip-actividad-EVALUACION');
        expect((await guardarYLeer())?.datosDrt?.actividad).toBe('EVALUACION');
      });

      it('oculta los campos químicos cuando se elige ningún cebo', async () => {
        await abrirDrt();
        tocar('chip-cebo-BLOQUE_5G');
        tocar('boton-agregar-segundo-lote');
        expect(testRuntime.queryByTestId('input-cebo-visita-lote2')).not.toBeNull();

        tocar('chip-cebo-NINGUNO');
        expect(testRuntime.getTextContent(testRuntime.getByTestId('nota-cebo-ninguno'))).toBe(
          'Solo se usarán trampas mecánicas, de goma o captura en esta visita.',
        );
        for (const id of [
          'input-cebo-visita-componente', 'input-cebo-visita-gramos', 'cebo-gramos-chip-5',
          'input-cebo-visita-lote', 'selector-cebo-visita-vencimiento-abrir',
          'input-cebo-visita-lote2', 'selector-cebo-visita-vencimiento2-abrir',
          'boton-agregar-segundo-lote', 'boton-quitar-segundo-lote',
        ]) {
          expect(testRuntime.queryByTestId(id)).toBeNull();
        }
      });

      it('sugiere los gramos del bloque y permite elegir una cantidad desde los chips', async () => {
        await abrirDrt();
        const valorGramos = () => testRuntime.getByTestId('input-cebo-visita-gramos').props.value;
        tocar('chip-cebo-BLOQUE_10G');
        expect(valorGramos()).toBe('10');
        tocar('chip-cebo-BLOQUE_5G');
        expect(valorGramos()).toBe('5');
        tocar('chip-cebo-BLOQUE_10G');
        expect(valorGramos()).toBe('10');

        for (const gramos of [5, 10, 20, 40]) {
          const id = `cebo-gramos-chip-${gramos}`;
          tocar(id);
          expect(valorGramos()).toBe(String(gramos));
          expect(estadoChip(id)).toMatchObject({ selected: true });
        }

        tocar('chip-cebo-BLOQUE_5G');
        expect(valorGramos()).toBe('40');
      });

      it('sugiere el tipo de trampa de la planilla y conserva el cambio manual', async () => {
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', requiereCertificado: false },
        });
        const fecha = '2026-04-15';
        const base = crearFormularioCampo({
          cliente: { razonSocial: 'ALICORP S.A.A.' },
          sede: { nombre: 'PLANTA_CALLAO' },
          servicio: { id: SERVICIO_UUID, tipo: 'DESRATIZACION', tipoServicio: 'DRT', requiereCertificado: false },
          fecha, horaInicio: '08:00', horaFin: '09:30', tecnicoNombre: 'Juan Perez', tecnicoId: TECNICO_UUID,
        });
        await useBorradorStore.getState().actualizarUnificado(base, {
          servicioId: SERVICIO_UUID,
          clienteRazonSocial: base.clienteRazon,
          sedeDireccion: 'PLANTA_CALLAO',
          fecha,
          horaInicio: base.horaInicio,
          horaTermino: base.horaFin,
          roedoresDetectados: [],
          resultadosRecomendaciones: '',
          observacionesCliente: '',
          firmas: {
            personalResponsableNombre: 'Juan Perez', personalResponsableCargo: 'Técnico',
            clienteConformidadNombre: '', clienteConformidadCargo: '', fecha,
            responsableNoDisponible: false,
          },
          planillaEstaciones: [{ numero: 1, estado: 'SIN_ACTIVIDAD', tipoDispositivo: 'TRAMPA_GOMA' }],
          fotos: [],
        }, { usuarioId: TECNICO_UUID });

        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        irAPasoCampoDrt(testRuntime, 'diagnostico');
        expect(estadoChip('chip-trampa-PEGATINA')).toMatchObject({ selected: true });
        tocar('chip-trampa-JAULA');
        expect((await guardarYLeer())?.datosDrt?.tipoTrampa).toBe('JAULA');
      });

      it('el cebo de la visita se copia a las estaciones nuevas y a las existentes sin cebo propio', async () => {
        await abrirDrt();
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        // Dos estaciones creadas antes de definir el cebo: quedan vacías.
        tocar('boton-agregar-estacion');
        tocar('boton-agregar-estacion');
        irAPasoCampoDrt(testRuntime, 'personal');
        tocar('chip-cebo-PELLETS');
        escribir('input-cebo-visita-gramos', '30');
        escribir('input-cebo-visita-lote', 'L-A');
        let enDisco = await guardarYLeer();
        let estaciones = enDisco?.datosDrt?.planillaEstaciones ?? [];
        expect(estaciones.map((e) => [e.tipoCebo, e.cantidadGramos, e.lote])).toEqual([
          ['PELLETS', 30, 'L-A'],
          ['PELLETS', 30, 'L-A'],
        ]);

        // La estación 2 pasa a tener cebo propio y deja de seguir la visita.
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        tocar('tile-estacion-2');
        expect(testRuntime.queryByTestId('input-lote-estacion-2')).toBeNull();
        tocar('boton-mas-estacion');
        expect(testRuntime.queryByTestId('input-lote-estacion-2')).toBeNull();
        tocar('boton-cambiar-cebo-2');
        escribir('input-lote-estacion-2', 'L-PROPIO');
        irAPasoCampoDrt(testRuntime, 'personal');
        escribir('input-cebo-visita-lote', 'L-B');
        enDisco = await guardarYLeer();
        estaciones = enDisco?.datosDrt?.planillaEstaciones ?? [];
        expect(estaciones.map((e) => e.lote)).toEqual(['L-B', 'L-PROPIO']);
        expect(enDisco?.datosCampo?.drtLocal?.ceboPropio).toEqual(['#2']);
        expect(enDisco?.datosCampo?.drtLocal?.ceboVisita.lote).toBe('L-B');

        // "Usar el cebo de la visita" devuelve la estación al valor por defecto.
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        tocar('tile-estacion-2');
        tocar('boton-mas-estacion');
        tocar('boton-usar-cebo-visita-2');
        expect(testRuntime.queryByTestId('cebo-visita-estacion-2')).not.toBeNull();
        enDisco = await guardarYLeer();
        expect((enDisco?.datosDrt?.planillaEstaciones ?? []).map((e) => e.lote)).toEqual(['L-B', 'L-B']);
        expect(enDisco?.datosCampo?.drtLocal?.ceboPropio).toEqual([]);
      });

      it('Diagnóstico de un DRT no ofrece hallazgos de insectos, y las condiciones ambientales son una sección opcional', async () => {
        await abrirDrt();
        irAPasoCampoDrt(testRuntime, 'diagnostico');
        const texto = testRuntime.getTextContent();
        expect(texto).toContain('Actividad de roedores en área perimetral');
        expect(texto).not.toContain('insectos rastreros');
        expect(texto).toContain('Nivel de infestación (*)');
        tocar('toggle-detalles-diagnostico');
        expect(testRuntime.getTextContent()).toContain('Condiciones ambientales (opcional)');
        expect(testRuntime.getByTestId('seccion-condiciones-cabecera').props.accessibilityState).toMatchObject({ expanded: false });
        tocar('seccion-condiciones-cabecera');
        expect(testRuntime.getByTestId('seccion-condiciones-cabecera').props.accessibilityState).toMatchObject({ expanded: true });
      });

      it('Insumos: un insumo sin aplicar muestra qué se pedirá al marcarlo aplicado', async () => {
        const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', requiereCertificado: false, insumosAutorizados: [insumoId] },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        irAPasoCampoDrt(testRuntime, 'insumos');
        expect(testRuntime.getTextContent(testRuntime.getByTestId('aviso-insumo-drt-calculado'))).toBe(
          'El consumo del cebo se calcula desde las estaciones. Solo edite o marque otro insumo si aplicó un producto adicional.',
        );
        expect(testRuntime.getTextContent(testRuntime.getByTestId(`ayuda-insumo-${insumoId}`))).toContain(
          'Marque «Aplicado» para registrar lote y consumo.',
        );
        tocar(`insumo-toggle-aplicado-${insumoId}`);
        expect(testRuntime.queryByTestId(`ayuda-insumo-${insumoId}`)).toBeNull();
      });

      it('lleva el cebo y los gramos al insumo y conserva la cantidad editada al continuar el borrador', async () => {
        const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', requiereCertificado: false, insumosAutorizados: [insumoId] },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        tocar('chip-actividad-MONITOREO');
        tocar('chip-cebo-BLOQUE_10G');
        escribir('input-cebo-visita-lote', 'L-VIS');
        escribir('input-cebo-visita-gramos', '20');
        tocar('selector-cebo-visita-vencimiento-mas-1-anio');

        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        tocar('boton-agregar-estacion');
        tocar('chip-estado-estacion-CON_CONSUMO');
        tocar('chip-porcentaje-estacion-1-50');
        irAPasoCampoDrt(testRuntime, 'insumos');
        expect(testRuntime.getByTestId(`lote-chip-${insumoId}-L-VIS`).props.accessibilityState).toMatchObject({ selected: true });
        // D2a-5: el raticida se mide en bloques: 10 g repuestos son 1 bloque de 10 g (el servidor no convierte g a BLOQUE).
        expect(testRuntime.getByTestId(`input-cantidad-${insumoId}`).props.value).toBe('1');
        expect(testRuntime.getTextContent(testRuntime.getByTestId(`unidad-fija-${insumoId}`))).toBe('bloque');
        escribir(`input-cantidad-${insumoId}`, '16');
        const guardado = await guardarYLeer();
        expect(guardado?.datosCampo?.insumos[0]).toMatchObject({ aplicado: true, lote: 'L-VIS', cantidad: '16', unidad: 'bloque' });
        expect(guardado?.datosCampo?.insumos[0].vencimiento).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(guardado?.datosCampo?.insumos[0].vencimiento).toBe(guardado?.datosCampo?.drtLocal?.ceboVisita.vencimiento);

        testRuntime.unmount();
        await useBorradorStore.getState().restaurarActivoDeUsuario(TECNICO_UUID);
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        irAPasoCampoDrt(testRuntime, 'personal');
        escribir('input-cebo-visita-lote', 'L-NUEVO');
        escribir('input-cebo-visita-gramos', '40');
        irAPasoCampoDrt(testRuntime, 'insumos');
        expect(testRuntime.getByTestId(`lote-chip-${insumoId}-L-NUEVO`).props.accessibilityState).toMatchObject({ selected: true });
        expect(testRuntime.getByTestId(`input-cantidad-${insumoId}`).props.value).toBe('16');
      });

      it('muestra la cantidad de cada lote usado, deja corregirla y la envía en el cierre', async () => {
        const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', requiereCertificado: false, insumosAutorizados: [insumoId] },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        tocar('chip-actividad-MONITOREO');
        tocar('chip-cebo-BLOQUE_10G');
        escribir('input-cebo-visita-lote', 'L-A');
        escribir('input-cebo-visita-gramos', '20');
        tocar('selector-cebo-visita-vencimiento-mas-1-anio');
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        for (const n of [1, 2]) {
          tocar('boton-agregar-estacion');
          tocar('chip-estado-estacion-CON_CONSUMO');
          tocar(`chip-porcentaje-estacion-${n}-50`);
        }
        tocar('boton-mas-estacion');
        tocar('boton-cambiar-cebo-2');
        escribir('input-lote-estacion-2', 'L-B');

        irAPasoCampoDrt(testRuntime, 'insumos');
        expect(testRuntime.getByTestId(`input-cantidad-${insumoId}`).props.value).toBe('1');
        expect(testRuntime.getTextContent(testRuntime.getByTestId(`lote-adicional-${insumoId}-L-B`))).toContain('L-B');
        expect(testRuntime.getByTestId(`input-cantidad-lote-${insumoId}-L-B`).props.value).toBe('1');
        escribir(`input-cantidad-lote-${insumoId}-L-B`, '1,5');
        const guardado = await guardarYLeer();
        expect(aCerrarInspeccionPayload(guardado!.datosCampo!).consumos?.map((c) => [c.lote, c.cantidadUtilizada, c.unidad])).toEqual([
          ['L-A', 1, 'bloque'],
          ['L-B', 1.5, 'bloque'],
        ]);
      });

      it('D2a-11: el nivel de infestación viene sugerido por el consumo de las estaciones y se puede cambiar', async () => {
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', requiereCertificado: false, insumosAutorizados: [INSUMOS_CATALOGO_SEMILLA[1].id] },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        tocar('chip-actividad-MONITOREO');
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        tocar('boton-agregar-estacion');
        tocar('chip-estado-estacion-CON_CONSUMO');
        irAPasoCampoDrt(testRuntime, 'diagnostico');
        expect(testRuntime.getByTestId('nivel-infestacion-Alto').props.accessibilityState).toMatchObject({ selected: true });
        expect(testRuntime.getTextContent(testRuntime.getByTestId('nivel-infestacion-sugerido'))).toContain('1 de 1 estaciones con actividad');
        tocar('nivel-infestacion-Bajo');
        expect(testRuntime.getByTestId('nivel-infestacion-Bajo').props.accessibilityState).toMatchObject({ selected: true });
      });

      it('segundo lote opcional: se agrega y se quita, y se guarda en el borrador local', async () => {
        await abrirDrt();
        irAPasoCampoDrt(testRuntime, 'personal');
        expect(testRuntime.queryByTestId('input-cebo-visita-lote2')).toBeNull();
        tocar('boton-agregar-segundo-lote');
        escribir('input-cebo-visita-lote2', 'L-2');
        let enDisco = await guardarYLeer();
        expect(enDisco?.datosCampo?.drtLocal?.ceboVisita).toMatchObject({ segundoLote: true, lote2: 'L-2' });
        tocar('boton-quitar-segundo-lote');
        enDisco = await guardarYLeer();
        expect(enDisco?.datosCampo?.drtLocal?.ceboVisita).toMatchObject({ segundoLote: false, lote2: '' });
      });

      it.each([true, false])('aplica el segundo lote con su vencimiento (también hay lote principal: %s)', async (dosLotes) => {
        const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
        const otroId = INSUMOS_CATALOGO_SEMILLA[0].id;
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', insumosAutorizados: [insumoId, otroId] },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        tocar('chip-cebo-BLOQUE_10G');
        if (dosLotes) {
          escribir('input-cebo-visita-lote', 'L-1');
          tocar('selector-cebo-visita-vencimiento-mas-1-anio');
        }
        tocar('boton-agregar-segundo-lote');
        escribir('input-cebo-visita-lote2', 'L-2');
        tocar('selector-cebo-visita-vencimiento2-abrir');

        irAPasoCampoDrt(testRuntime, 'insumos');
        const inputLote = `input-lote-${insumoId}`;
        const aplicado = `insumo-toggle-aplicado-${insumoId}`;
        if (dosLotes) {
          // Sin reposición el cebo no viene «Aplicado» (D2b): se marca a mano.
          tocar(aplicado);
          tocar(`lote-chip-${insumoId}-otro`);
          expect(testRuntime.getByTestId(inputLote).props.value).toBe('');
          expect(testRuntime.queryByTestId(`lote-chip-${insumoId}-L-1`)).not.toBeNull();
          tocar(`lote-chip-${insumoId}-L-2`);
        } else {
          tocar(aplicado);
        }
        expect(testRuntime.getByTestId(`lote-chip-${insumoId}-L-2`).props.accessibilityState).toMatchObject({ selected: true });
        const borrador = await guardarYLeer();
        const aplicadoGuardado = borrador?.datosCampo?.insumos.find((i) => i.insumoId === insumoId);
        expect(aplicadoGuardado).toMatchObject({ lote: 'L-2', vencimiento: '2027-06-15' });
        tocar(`lote-chip-${insumoId}-otro`);
        escribir(inputLote, 'MANUAL');
        expect(testRuntime.getByTestId(inputLote).props.value).toBe('MANUAL');
        tocar(`insumo-toggle-aplicado-${otroId}`);
        expect(testRuntime.queryByTestId(`lotes-sugeridos-${otroId}`)).toBeNull();
      });

      it('sin lotes con stock (lista vacía) avisa y no propone el de la última visita, también tras leer el borrador de SQLite', async () => {
        const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: {
            tipoServicio: 'DRT',
            insumosAutorizados: [{ insumoId, nombreComercial: 'Raticida Bloque', principioActivo: 'Brodifacoum', lotesDisponibles: [] }],
            ultimaVisita: { fecha: '2026-11-01', metodos: [], equipos: [], cebo: { tipoCebo: 'BLOQUE_10G', lote: 'L-AGOTADO', vencimiento: '2027-06-30' } },
          },
        });
        await useBorradorStore.getState().restaurarActivoDeUsuario(TECNICO_UUID);
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        expect(testRuntime.getByTestId('input-cebo-visita-lote').props.value).toBe('');
        expect(testRuntime.getTextContent(testRuntime.getByTestId('aviso-cebo-lote'))).toContain('no tiene lotes con stock');
        const guardado = await guardarYLeer();
        expect(guardado?.datosCampo?.insumos[0].lotesDisponibles).toEqual([]);
      });

      it('muestra chips de lotes de Inventario en Paso 1 DRT (Datos y cebo) y rellena lote y vencimiento', async () => {
        const insumoId = INSUMOS_CATALOGO_SEMILLA[1].id;
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: {
            tipoServicio: 'DRT',
            insumosAutorizados: [{
              insumoId,
              nombreComercial: 'Bromatox Bloque',
              principioActivo: 'Brodifacoum',
              lotesDisponibles: [
                { lote: 'LT-BROMA-25A', cantidadDisponible: 10, unidadMedida: 'KG', fechaVencimiento: '2027-09-15' },
                { lote: 'LT-BROMA-26B', cantidadDisponible: 4, unidadMedida: 'KG', fechaVencimiento: null },
              ],
            }],
          },
        });
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
        expect(testRuntime.queryByTestId('cebo-lote-chip-LT-BROMA-25A')).not.toBeNull();
        // Ya viene propuesto: es el que vence primero.
        expect(testRuntime.getByTestId('cebo-lote-chip-LT-BROMA-25A').props.accessibilityState).toMatchObject({ selected: true });
        expect(testRuntime.getTextContent(testRuntime.getByTestId('selector-cebo-visita-vencimiento-valor'))).toContain('2027');
        tocar('cebo-lote-chip-LT-BROMA-26B');
        expect(testRuntime.getByTestId('cebo-lote-chip-LT-BROMA-26B').props.accessibilityState).toMatchObject({ selected: true });
        expect(testRuntime.getTextContent(testRuntime.getByTestId('selector-cebo-visita-vencimiento-valor'))).toBe('Elegir fecha');
      });

      it('Resultados DRT: se calculan desde las estaciones y cada número se puede corregir y volver al cálculo', async () => {
        await abrirDrt();
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        tocar('boton-agregar-estacion');
        tocar('boton-agregar-estacion');
        tocar('tile-estacion-2');
        tocar('chip-estado-estacion-CON_CONSUMO');
        irAPasoCampoDrt(testRuntime, 'diagnostico');
        expect(testRuntime.getTextContent(testRuntime.getByTestId('resumen-resultados-drt'))).toContain(
          '2 estaciones: 1 sin actividad, 1 con consumo (cebo).',
        );
        tocar('btn-ajustar-resultados-drt');
        const valor = (id: string) => testRuntime.getByTestId(id).props.value;
        expect(valor('input-cebos-instalados')).toBe('2');
        expect(valor('input-cebos-consumidos')).toBe('1');
        expect(testRuntime.queryByTestId('boton-actualizar-planilla')).toBeNull();
        expect(testRuntime.getTextContent()).not.toContain('Actualizar con suma de planilla');

        escribir('input-cebos-consumidos', '2');
        expect(valor('input-cebos-consumidos')).toBe('2');
        expect(testRuntime.getTextContent(testRuntime.getByTestId('origen-cebosConsumidos'))).toBe('Editado a mano');
        const enDisco = await guardarYLeer();
        expect(enDisco?.datosCampo?.drtLocal?.resultadosManual).toEqual(['cebosConsumidos']);
        expect(enDisco?.datosDrt?.cebosConsumidos).toBe(2);

        // Un cambio en las estaciones no pisa lo corregido a mano, pero sí actualiza lo calculado.
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        tocar('boton-agregar-estacion');
        irAPasoCampoDrt(testRuntime, 'diagnostico');
        expect(valor('input-cebos-instalados')).toBe('3');
        expect(valor('input-cebos-consumidos')).toBe('2');

        tocar('volver-calculo-cebosConsumidos');
        if (testRuntime.queryByTestId('btn-ajustar-resultados-drt')) {
          tocar('btn-ajustar-resultados-drt');
        }
        expect(valor('input-cebos-consumidos')).toBe('1');
        expect(testRuntime.getTextContent(testRuntime.getByTestId('origen-cebosConsumidos'))).toBe('Calculado');
      });

      it('un borrador anterior (sin datos locales de la visita) abre sin romper y toma el cebo de sus estaciones', async () => {
        const base = crearFormularioCampo({
          cliente: { razonSocial: 'ALICORP S.A.A.' },
          sede: { nombre: 'PLANTA_CALLAO' },
          servicio: { id: SERVICIO_UUID, tipo: 'DESRATIZACION', tipoServicio: 'DRT', requiereCertificado: false },
          fecha: '2026-04-15',
          horaInicio: '08:00',
          horaFin: '09:30',
          tecnicoNombre: 'Juan Perez',
          tecnicoId: TECNICO_UUID,
        });
        expect(base.drtLocal).toBeUndefined();
        await prepararBorrador({
          servicioTipo: 'DESRATIZACION',
          configServicio: { tipoServicio: 'DRT', requiereCertificado: false },
        });
        const estacion = (numero: number, lote: string) => ({
          numero,
          estado: 'SIN_ACTIVIDAD' as const,
          tipoCebo: 'BLOQUE_10G',
          cantidadGramos: 20,
          lote,
          vencimiento: '2027-05-01',
          estadoFisico: 'BUENAS_CONDICIONES' as const,
        });
        await useBorradorStore.getState().actualizarUnificado(
          base,
          {
            servicioId: SERVICIO_UUID,
            clienteRazonSocial: 'ALICORP S.A.A.',
            sedeDireccion: 'PLANTA_CALLAO',
            fecha: '2026-04-15',
            areaTratadaM2: 100,
            horaInicio: '08:00',
            horaTermino: '09:30',
            actividad: 'MONITOREO',
            tipoCebo: 'BLOQUE_10G',
            roedoresDetectados: [],
            resultadosRecomendaciones: '',
            observacionesCliente: '',
            firmas: {
              personalResponsableNombre: 'Juan Perez',
              personalResponsableCargo: 'Técnico',
              clienteConformidadNombre: '',
              clienteConformidadCargo: '',
              fecha: '2026-04-15',
              responsableNoDisponible: false,
            },
            planillaEstaciones: [estacion(1, 'L-X'), estacion(2, 'L-X'), estacion(3, 'L-OTRO')],
            fotos: [],
          },
          { usuarioId: TECNICO_UUID },
        );
        testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

        irAPasoCampoDrt(testRuntime, 'personal');
        expect(testRuntime.getByTestId('input-cebo-visita-lote').props.value).toBe('L-X');
        expect(testRuntime.getByTestId('input-cebo-visita-gramos').props.value).toBe('20');

        // Las estaciones con el cebo de la visita lo muestran colapsado; la que tenía otro lote queda como propia.
        irAPasoCampoDrt(testRuntime, 'drt_estaciones');
        tocar('tile-estacion-1');
        tocar('boton-mas-estacion');
        expect(testRuntime.queryByTestId('cebo-visita-estacion-1')).not.toBeNull();
        tocar('tile-estacion-3');
        tocar('boton-mas-estacion');
        expect(testRuntime.queryByTestId('cebo-visita-estacion-3')).toBeNull();
        expect(testRuntime.getByTestId('input-lote-estacion-3').props.value).toBe('L-OTRO');

        // Cambiar el cebo de la visita no pisa la estación con cebo propio.
        irAPasoCampoDrt(testRuntime, 'personal');
        escribir('input-cebo-visita-lote', 'L-Y');
        const enDisco = await guardarYLeer();
        expect((enDisco?.datosDrt?.planillaEstaciones ?? []).map((e) => e.lote)).toEqual(['L-Y', 'L-Y', 'L-OTRO']);
      });
    });
  });
  describe('Personal y firmas del acta (B4)', () => {
    const tocar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
    const escribir = (id: string, t: string) =>
      (testRuntime.getByTestId(id).props.onChangeText as (t: string) => void)(t);
    const abrir = async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      await flushMicrotasks(40);
    };

    it('el técnico logueado aparece con su nombre y con el cargo y el DNI de la sesión', async () => {
      await abrir();
      expect(testRuntime.getTextContent(testRuntime.getByTestId('integrante-0'))).toContain('Juan Perez');
      tocar('integrante-editar-0');
      expect(testRuntime.getByTestId('integrante-0-dni').props.value).toBe('12345678');
      expect(testRuntime.getByTestId('integrante-0-cargo-Técnico').props.accessibilityState).toMatchObject({ selected: true });
    });

    it.each([
      ['SUPERVISOR', 'Supervisor'],
      ['ADMINISTRADOR', 'Administrador'],
    ] as const)('prellena el cargo de %s desde el primer render', async (cargo, esperado) => {
      useAuthStore.setState({ usuario: { ...useAuthStore.getState().usuario!, cargo } });
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      tocar('integrante-editar-0');
      expect(testRuntime.getByTestId('integrante-0-dni').props.value).toBe('12345678');
      expect(testRuntime.getByTestId('integrante-0-cargo-texto').props.value).toBe(esperado);
    });

    it('el DNI solo admite dígitos y 8 como máximo; el cargo se elige con chips o se escribe en "Otro"', async () => {
      await abrir();
      tocar('integrante-editar-0');
      expect(testRuntime.getByTestId('integrante-0-dni').props.keyboardType).toBe('number-pad');
      expect(testRuntime.getByTestId('integrante-0-dni').props.maxLength).toBe(8);
      escribir('integrante-0-dni', '45a678-9123456');
      expect(testRuntime.getByTestId('integrante-0-dni').props.value).toBe('45678912');

      tocar('integrante-0-cargo-Ayudante');
      expect(testRuntime.getByTestId('integrante-0-cargo-Ayudante').props.accessibilityState).toMatchObject({ selected: true });
      tocar('integrante-0-cargo-otro');
      escribir('integrante-0-cargo-texto', 'Operario de fumigación');
      expect(testRuntime.getByTestId('integrante-0-cargo-texto').props.value).toBe('Operario de fumigación');
    });

    it('agrega más integrantes con cargo y DNI por completar y marca lo que falta al intentar finalizar', async () => {
      await abrir();
      escribir('input-nuevo-integrante', 'Diana Rivas');
      tocar('boton-agregar-integrante');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('integrante-1'))).toContain('Diana Rivas');

      irAPasoCampo(testRuntime, 'conformidad');
      tocar('boton-cerrar-inspeccion');
      await flushMicrotasks();
      // Vuelve al paso 1: Diana no tiene cargo ni DNI.
      expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toContain('Paso 1 de 5');
      const texto = testRuntime.getTextContent(testRuntime.getByTestId('integrante-1'));
      expect(texto).toContain('Elija o escriba el cargo.');
      expect(texto).toContain('El DNI debe tener 8 dígitos.');
    });

    it('recuerda el DNI y el cargo del técnico logueado para el próximo servicio', async () => {
      const repo = new PreferenciasTecnicoRepository();
      await abrir();
      tocar('integrante-editar-0');
      escribir('integrante-0-dni', '87654321');
      tocar('integrante-0-cargo-Supervisor de campo');
      await flushMicrotasks(40);
      expect(await repo.obtener(TECNICO_UUID)).toMatchObject({ dni: '87654321', cargo: 'Supervisor de campo' });

      // Otro servicio: lo recordado reemplaza lo que venía de la sesión.
      testRuntime.unmount();
      await useBorradorStore.getState().eliminarBorrador(SERVICIO_UUID);
      await abrir();
      tocar('integrante-editar-0');
      expect(testRuntime.getByTestId('integrante-0-dni').props.value).toBe('87654321');
      expect(testRuntime.getByTestId('integrante-0-cargo-Supervisor de campo').props.accessibilityState).toMatchObject({ selected: true });
    });

    it('la firma del técnico es obligatoria y solo se recuerda si el técnico elige guardarla', async () => {
      const repo = new PreferenciasTecnicoRepository();
      await abrir();
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('boton-usar-firma-guardada-tecnico')).toBeNull();
      expect(testRuntime.queryByTestId('firma-supervisor')).toBeNull();

      // Sin firma del técnico, al finalizar se marca como faltante.
      tocar('boton-cerrar-inspeccion');
      await flushMicrotasks();
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('firma-tecnico'))).toContain('Capture la firma del técnico responsable.');

      firmarComo('tecnico');
      await flushMicrotasks(40);
      const preview = testRuntime.getByTestId('preview-firma-tecnico');
      const firma = (preview.props.source as { uri: string }).uri;
      expect(esFirmaDataUriValida(firma)).toBe(true);
      expect((await repo.obtener(TECNICO_UUID)).firmaDataUri).toBeUndefined();
      await (testRuntime.getByTestId('boton-guardar-firma-habitual-tecnico').props.onPress as () => Promise<void>)();
      expect((await repo.obtener(TECNICO_UUID)).firmaDataUri).toBe(firma);
      expect(testRuntime.queryByTestId('boton-volver-a-firmar-tecnico')).not.toBeNull();
    });

    it('aplica la firma habitual al abrir, y permite borrarla o volver a usarla', async () => {
      await new PreferenciasTecnicoRepository().guardar(TECNICO_UUID, { firmaDataUri: FIRMA_PNG_PRUEBA });
      await abrir();
      irAPasoCampo(testRuntime, 'conformidad');
      const preview = testRuntime.getByTestId('preview-firma-tecnico');
      expect((preview.props.source as { uri: string }).uri).toBe(FIRMA_PNG_PRUEBA);
      expect(testRuntime.queryByTestId('boton-usar-firma-guardada-tecnico')).toBeNull();
      tocar('boton-borrar-firma-tecnico');
      expect(testRuntime.queryByTestId('preview-firma-tecnico')).toBeNull();
      tocar('boton-usar-firma-guardada-tecnico');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('confirmacion-firma-guardada'))).toBe('Firma aplicada');
      expect(testRuntime.queryByTestId('boton-usar-firma-guardada-tecnico')).toBeNull();
      tocar('boton-volver-a-firmar-tecnico');
      expect(testRuntime.queryByTestId('lienzo-firma')).not.toBeNull();
      await vi.advanceTimersByTimeAsync(4000);
      expect(testRuntime.queryByTestId('confirmacion-firma-guardada')).toBeNull();
    });

    it('no ofrece la firma habitual del usuario si otra persona figura como técnico responsable', async () => {
      await new PreferenciasTecnicoRepository().guardarFirmaHabitual(TECNICO_UUID, FIRMA_PNG_PRUEBA);
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      tocar('integrante-editar-0');
      tocar('integrante-0-cargo-Ayudante');
      escribir('input-nuevo-integrante', 'Diana Rivas');
      tocar('boton-agregar-integrante');
      tocar('integrante-1-cargo-Técnico');
      await flushMicrotasks(40);
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('boton-usar-firma-guardada-tecnico')).toBeNull();
      expect(testRuntime.queryByTestId('preview-firma-tecnico')).toBeNull();
      firmarComo('tecnico');
      expect(testRuntime.queryByTestId('boton-guardar-firma-habitual-tecnico')).toBeNull();
    });

    it('retira la firma habitual aplicada cuando cambia el técnico responsable', async () => {
      await new PreferenciasTecnicoRepository().guardarFirmaHabitual(TECNICO_UUID, FIRMA_PNG_PRUEBA);
      await abrir();
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('preview-firma-tecnico')).not.toBeNull();

      irAPasoCampo(testRuntime, 'personal');
      escribir('input-nuevo-integrante', 'Diana Rivas');
      tocar('boton-agregar-integrante');
      tocar('integrante-1-cargo-Técnico');
      tocar('integrante-editar-0');
      tocar('integrante-0-cargo-Ayudante');
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('preview-firma-tecnico')).toBeNull();
    });

    it('la firma del supervisor solo se ofrece si hay un integrante con cargo Supervisor, y es opcional', async () => {
      await abrir();
      escribir('input-nuevo-integrante', 'Diana Rivas');
      tocar('boton-agregar-integrante');
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('firma-supervisor')).toBeNull();

      irAPasoCampo(testRuntime, 'personal');
      tocar('integrante-1-cargo-Supervisor de campo');
      escribir('integrante-1-dni', '40123456');
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('firma-supervisor'))).toContain('(opcional)');
      firmarComo('supervisor');
      expect(testRuntime.queryByTestId('preview-firma-supervisor')).not.toBeNull();

      // Si ya no hay supervisor entre el personal, su firma deja de ofrecerse y de enviarse.
      irAPasoCampo(testRuntime, 'personal');
      tocar('integrante-editar-1');
      tocar('integrante-1-cargo-Ayudante');
      irAPasoCampo(testRuntime, 'conformidad');
      expect(testRuntime.queryByTestId('firma-supervisor')).toBeNull();
      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosCampo?.firmaSupervisor ?? null).toBeNull();
    });
  });

  describe('Catálogos de texto en Diagnóstico (B1)', () => {
    const tocar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
    const chips = (clave: string) => testRuntime.findAll((n) => n.props.testID === `catalogo-${clave}-chip`);
    const muchos = (prefijo: string, n: number) => Array.from({ length: n }, (_, i) => `${prefijo} ${i + 1}`);
    const catalogos: CatalogoTexto[] = [
      { id: 'hallazgos', titulo: 'Hallazgos', items: muchos('Hallazgo', 9) },
      { id: 'acciones-correctivas', titulo: 'Acciones', items: ['Acción única'] },
      { id: 'observaciones', titulo: 'Observaciones', items: ['Obs A', 'Obs B'] },
      { id: 'recomendaciones', titulo: 'Recomendaciones', items: ['Rec A'] },
    ];
    const abrir = async (guardados: CatalogoTexto[] | null) => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn(), catalogosRepo: { obtener: async () => guardados } });
      await flushMicrotasks(40);
      irAPasoCampo(testRuntime, 'diagnostico');
    };

    it('sin catálogos descargados usa el catálogo escrito en la app, sin "Ver todos" si caben', async () => {
      await abrir(null);
      const texto = testRuntime.getTextContent();
      expect(texto).toContain('Acciones correctivas');
      expect(texto).toContain('Sellado preventivo de accesos');
      expect(texto).toContain('Mantener despejada la franja de 30 cm de los zócalos');
      expect(testRuntime.queryByTestId('catalogo-hallazgos-ver-todos')).toBeNull();
    });

    it('con catálogos descargados muestra 6 y "Ver todos (N)", y la hoja busca y marca', async () => {
      await abrir(catalogos);
      expect(chips('hallazgos')).toHaveLength(6);
      expect(testRuntime.getTextContent(testRuntime.getByTestId('catalogo-hallazgos-ver-todos'))).toContain('Ver todos (9)');
      expect(testRuntime.getTextContent()).toContain('Acción única');
      expect(testRuntime.getTextContent()).not.toContain('Sellado preventivo de accesos');

      tocar('catalogo-hallazgos-ver-todos');
      const filas = () => testRuntime.findAll((n) => n.props.testID === 'catalogo-hallazgos-fila');
      expect(filas()).toHaveLength(9);
      (testRuntime.getByTestId('catalogo-hallazgos-buscar').props.onChangeText as (t: string) => void)('hallazgo 8');
      expect(filas()).toHaveLength(1);
      (filas()[0].props.onPress as () => void)();
      tocar('catalogo-hallazgos-cerrar');

      // El marcado fuera de los 6 primeros sigue visible y se puede quitar.
      expect(chips('hallazgos')).toHaveLength(7);
      const chipMarcado = chips('hallazgos').find((n) => testRuntime.getTextContent(n) === 'Hallazgo 8');
      expect(chipMarcado).toBeDefined();
      expect(testRuntime.getIconNames(chipMarcado)).toEqual(['Check']);
    });

    it('los cuatro tipos agregan su texto al formulario y se guarda en el borrador', async () => {
      await abrir(catalogos);
      const marcar = (clave: string, texto: string) => {
        const chip = chips(clave).find((c) => c.props.accessibilityLabel === texto);
        (chip?.props.onPress as () => void)();
      };
      marcar('hallazgos', 'Hallazgo 2');
      marcar('acciones', 'Acción única');
      tocar('toggle-detalles-diagnostico');
      marcar('observaciones', 'Obs B');
      marcar('recomendaciones', 'Rec A');
      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosCampo).toMatchObject({
        hallazgos: ['Hallazgo 2'],
        acciones: ['Acción única'],
        observaciones: ['Obs B'],
        recomendaciones: ['Rec A'],
      });
    });
  });


  describe('Formulario configurable desde Mantenimiento (§4, §4.5, §4.12, §13)', () => {
    const tocar = (id: string) => (testRuntime.getByTestId(id).props.onPress as () => void)();
    const catalogos: CatalogoTexto[] = [
      { id: 'metodos-aplicacion', titulo: 'Métodos', items: ['Aspersión dirigida'] },
      { id: 'niveles-infestacion', titulo: 'Niveles', items: ['Nulo', 'Severo'] },
      { id: 'tipos-infestacion', titulo: 'Tipos', items: ['Roedores'] },
      { id: 'hallazgos', titulo: 'Hallazgos', items: ['Excretas frescas'] },
    ];
    const configuracion = {
      etiquetas: [],
      camposPersonalizados: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          tipoServicio: null,
          bloque: 'DIAGNOSTICO' as const,
          etiqueta: 'Temperatura de cámara',
          tipo: 'NUMERO' as const,
          requerido: true,
          opciones: [],
          orden: 0,
          activo: true,
        },
      ],
    };
    const abrir = async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, {
        onVolver: vi.fn(),
        catalogosRepo: { obtener: async () => catalogos },
        configuracionRepo: { obtener: async () => configuracion },
      });
      await flushMicrotasks(40);
    };

    it('métodos, niveles y tipos de infestación salen de los catálogos descargados', async () => {
      await abrir();
      irAPasoCampo(testRuntime, 'insumos');
      expect(testRuntime.queryByTestId('metodo-chip-Aspersión dirigida')).not.toBeNull();
      irAPasoCampo(testRuntime, 'diagnostico');
      expect(testRuntime.queryByTestId('nivel-infestacion-Severo')).not.toBeNull();
      expect(testRuntime.queryByTestId('nivel-infestacion-Alto')).toBeNull();
      tocar('toggle-detalles-diagnostico');
      tocar('tipo-infestacion-Roedores');
      expect(testRuntime.getByTestId('tipo-infestacion-Roedores').props.accessibilityState).toMatchObject({ selected: true });
    });

    it('pide la zona de un hallazgo marcado y el campo personalizado en su paso', async () => {
      await abrir();
      irAPasoCampo(testRuntime, 'diagnostico');
      expect(testRuntime.queryByTestId('zonas-hallazgos')).toBeNull();
      (testRuntime.findAll((n) => n.props.testID === 'catalogo-hallazgos-chip')[0].props.onPress as () => void)();
      (testRuntime.getByTestId('zona-hallazgo-0').props.onChangeText as (t: string) => void)('Almacén');
      expect(testRuntime.getByTestId('zona-hallazgo-0').props.value).toBe('Almacén');
      expect(testRuntime.getTextContent()).toContain('Temperatura de cámara (*)');
      (testRuntime.getByTestId('campo-personalizado-11111111-1111-4111-8111-111111111111').props.onChangeText as (t: string) => void)('4');
      await (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => Promise<void>)();
      const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosCampo?.hallazgosZona).toEqual([{ hallazgo: 'Excretas frescas', zona: 'Almacén' }]);
      expect(enDisco?.datosCampo?.camposPersonalizados?.[0]).toMatchObject({ etiqueta: 'Temperatura de cámara', valor: 4 });
    });
  });

  describe('guardado sin pérdidas', () => {
    it('al salir de la pantalla guarda los cambios recientes (<1.5 s) aunque no se pulse Volver', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampo(testRuntime, 'diagnostico');
      tocarCampo('toggle-detalles-diagnostico');
      (testRuntime.getByTestId('input-observaciones-libre').props.onChangeText as (t: string) => void)(
        'Escrito justo antes de salir',
      );

      testRuntime.unmount();
      await flushMicrotasks(40);

      const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosCampo?.observacionesLibre).toBe('Escrito justo antes de salir');
    });

    it('si la app pasa a segundo plano guarda enseguida, sin esperar el autoguardado', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampo(testRuntime, 'diagnostico');
      tocarCampo('toggle-detalles-diagnostico');
      (testRuntime.getByTestId('input-observaciones-libre').props.onChangeText as (t: string) => void)(
        'Antes de contestar una llamada',
      );

      rnTools.triggerAppState('background');
      await flushMicrotasks(40);

      const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosCampo?.observacionesLibre).toBe('Antes de contestar una llamada');
    });

    it('guarda el borrador apenas se agrega una foto', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      const capturadorFotos: CapturadorFotosPort = {
        capturarDesdeCamara: vi.fn(async () => ({
          uri: 'file:///camera/a.jpg',
          nombre: 'a.jpg',
          mimeType: 'image/jpeg',
          buffer: new Uint8Array([0xff, 0xd8, 1, 0xff, 0xd9]),
        })),
        seleccionarDeGaleria: vi.fn(async () => null),
      };
      testRuntime.render(FormularioCampoScreen, {
        onVolver: vi.fn(),
        archivosRepo: new ArchivosLocalRepository(undefined, new MemoryFilesystemAdapter()),
        capturadorFotos,
      });
      irAPasoCampo(testRuntime, 'fotos');
      await (testRuntime.getByTestId('boton-capturar-camara').props.onPress as () => Promise<void>)();

      await vi.advanceTimersByTimeAsync(50);
      await flushMicrotasks(40);

      const enDisco = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(enDisco?.datosCampo?.fotos.map((f) => f.nombre)).toEqual(['a.jpg']);
    });

    it('recuerda el paso por su nombre: al reabrir vuelve al mismo paso aunque cambie la numeración', async () => {
      await prepararBorrador({ configServicio: { requiereCertificado: false } });
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });
      irAPasoCampo(testRuntime, 'fotos');
      await flushMicrotasks(40);

      const guardado = await new BorradorRepository().obtenerPorServicioId(SERVICIO_UUID, TECNICO_UUID);
      expect(guardado?.pasoActualClave).toBe('fotos');
      testRuntime.unmount();

      // Un número de paso viejo (p. ej. guardado antes de que el servicio pidiera certificado) no manda: manda el nombre.
      await new BorradorRepository().guardarPasoActual(SERVICIO_UUID, 2, TECNICO_UUID, 'fotos');
      await useBorradorStore.getState().restaurarActivoDeUsuario(TECNICO_UUID);
      testRuntime.render(FormularioCampoScreen, { onVolver: vi.fn() });

      expect(testRuntime.getTextContent(testRuntime.getByTestId('progreso-pasos-texto'))).toContain(
        'Fotos de evidencia',
      );
    });
  });
});
