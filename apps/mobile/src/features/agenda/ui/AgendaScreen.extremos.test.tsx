import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { flushMicrotasks } from '../../../test-utils/rn-test-harness';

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
// El boundary es una clase de React: el runtime de hooks de pruebas no la soporta; aquí se comporta como paso directo (se prueba aparte).
vi.mock('../../../shared/ui/ErrorBoundary', () => ({ ErrorBoundary: ({ children }: { children?: unknown }) => children ?? null }));
vi.mock('zustand', () => testRuntime.createZustandMock());
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));
vi.mock('expo-status-bar', () => ({
  StatusBar: (props: Record<string, unknown>) => ({ type: 'StatusBar', props }),
}));

import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { MobileApiClient } from '../../../shared/api/api-client';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { useAgendaStore } from '../model/agenda';
import { useSincronizacionStore } from '../../operaciones/model/use-sincronizacion-store';
import { useBorradorStore } from '../../operaciones/model/use-borrador-store';
import { AgendaScreen } from './AgendaScreen';

const TECNICO_UUID = '33333333-3333-4000-8000-000000000001';
const LARGO = 'X'.repeat(160);
const EMAIL_LARGO = `${'a'.repeat(90)}@${'b'.repeat(90)}.com`;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function visitaExtrema(n: number, sobre: Record<string, unknown> = {}) {
  return {
    id: uuid(1000 + n),
    numeroOrden: LARGO,
    fecha: '2026-01-01',
    hora: '08:30',
    clienteId: uuid(2000 + n),
    clienteRazonSocial: LARGO,
    proyectoId: uuid(3000 + n),
    sedeNombre: LARGO,
    sedeDireccion: EMAIL_LARGO,
    servicioId: uuid(4000 + n),
    servicioTipo: LARGO,
    tipoServicio: 'DSF',
    requiereCertificado: false,
    insumosAutorizados: [],
    dosisReferencial: {},
    equiposAutorizados: [],
    tecnicoTitularId: TECNICO_UUID,
    observaciones: LARGO,
    estadoCampo: 'PENDIENTE',
    ...sobre,
  };
}

function sedeExtrema(n: number, clienteN: number, sobre: Record<string, unknown> = {}) {
  return {
    proyectoId: uuid(5000 + n),
    clienteId: uuid(6000 + clienteN),
    clienteRazonSocial: clienteN % 2 ? LARGO : `Cliente ${clienteN} Ñandú 東京 🐀`,
    sedeNombre: n % 2 ? LARGO : 'Sede Ñ',
    sedeDireccion: EMAIL_LARGO,
    distrito: 'Lurín',
    servicios: [
      {
        servicioId: uuid(7000 + n),
        tipoServicio: 'DSF',
        requiereCertificado: false,
        insumosAutorizados: [],
        dosisReferencial: {},
        equiposAutorizados: [],
      },
    ],
    ...sobre,
  };
}

const textos = () => testRuntime.findAll((n) => n.type === 'Text');
const contenido = (n: Parameters<typeof testRuntime.getTextContent>[0]) => testRuntime.getTextContent(n);

/** Todo texto que contiene el dato de 160 caracteres debe poder truncarse (numberOfLines). */
function textosLargosSinTope() {
  return textos().filter((n) => contenido(n).includes('XXXXXXXXXX') && !n.props.numberOfLines);
}

async function esperarCarga() {
  await flushMicrotasks();
  await vi.waitFor(() => expect(useAgendaStore.getState().cargando).toBe(false));
  await flushMicrotasks();
}

async function irA(tab: string) {
  await esperarCarga();
  (testRuntime.getByTestId(tab).props.onPress as () => void)();
  await flushMicrotasks();
}

describe('AgendaScreen con datos extremos', () => {
  let visitas: unknown[] = [];
  let sedes: unknown[] = [];
  let cerrados: unknown[] = [];

  beforeEach(async () => {
    rnTools.reset();
    visitas = [];
    sedes = [];
    cerrados = [];
    vi.spyOn(MobileApiClient.prototype, 'obtenerAgenda').mockImplementation(async (fecha: string) => ({
      fecha,
      visitas: visitas as never,
    }));
    vi.spyOn(MobileApiClient.prototype, 'obtenerSedesActivas').mockImplementation(
      async () => ({ sedes: sedes as never }),
    );
    vi.spyOn(MobileApiClient.prototype, 'obtenerMisServicios').mockImplementation(
      async () => cerrados as never,
    );
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useAgendaStore.getState().reiniciarEstado();
    useBorradorStore.setState({ borrador: null, borradores: [], colaEnvioPendiente: false, errorPersistencia: null });
    useAuthStore.setState({
      token: 'token-test',
      estado: 'AUTENTICADO',
      error: null,
      usuario: {
        id: TECNICO_UUID,
        dni: '12345678',
        nombres: null as never,
        apellidos: 'Z',
        cargo: 'TECNICO_OPERADOR',
        usuario: 'Z',
      },
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    testRuntime.unmount();
    await cerrarBaseDeDatos();
  });

  it('visitas con textos de 160 caracteres, sin hora y sin observaciones: truncan y no muestran "undefined" ni "null"', async () => {
    visitas = [
      visitaExtrema(1),
      visitaExtrema(2, { hora: undefined, observaciones: null, numeroOrden: undefined, tecnicoTitularId: null }),
      visitaExtrema(3, { tecnicoTitularId: 'otro-tecnico' }),
    ];
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBe(3));
    await esperarCarga();

    const texto = testRuntime.getTextContent();
    expect(texto).not.toMatch(/undefined|null|NaN/);
    expect(texto).toContain('Z'); // nombre del técnico sin "null"
    expect(textosLargosSinTope()).toEqual([]);
  });

  it('al cerrarse un servicio en el servidor vuelve a pedir la agenda (saldos nuevos), una sola vez', async () => {
    visitas = [visitaExtrema(1)];
    const pedidas = vi.mocked(MobileApiClient.prototype.obtenerAgenda);
    testRuntime.render(AgendaScreen);
    await esperarCarga();
    const antes = pedidas.mock.calls.length;
    const pasada = async (ultimaPasada: string, estado: 'CERRADO' | 'SIN_PENDIENTES') => {
      useSincronizacionStore.setState({ ultimaPasada, resultados: { s1: { servicioId: 's1', estado } as never } });
      await esperarCarga();
    };
    await pasada('2026-12-28T10:00:00.000Z', 'SIN_PENDIENTES');
    expect(pedidas.mock.calls.length).toBe(antes);
    await pasada('2026-12-28T10:01:00.000Z', 'CERRADO');
    expect(pedidas.mock.calls.length).toBe(antes + 1);
    await pasada('2026-12-28T10:02:00.000Z', 'CERRADO');
    expect(pedidas.mock.calls.length).toBe(antes + 1);
    useSincronizacionStore.setState({ ultimaPasada: null, resultados: {} });
  });

  it('letra grande: la orden, la hora y el distintivo de la tarjeta bajan de línea en vez de salirse', async () => {
    visitas = [visitaExtrema(1, { numeroOrden: 'ORD-LETRA', hora: '08:30' })];
    testRuntime.render(AgendaScreen);
    await vi.waitFor(() => expect(useAgendaStore.getState().items.length).toBe(1));
    await esperarCarga();

    const filas = testRuntime
      .findAll((n) => n.type === 'View' && contenido(n).startsWith('ORD-LETRA') && contenido(n).includes('08:30 hrs'))
      .map((n) => Object.assign({}, ...[n.props.style].flat(9).filter(Boolean)) as { flexDirection?: string; flexWrap?: string })
      .filter((e) => e.flexDirection === 'row');
    expect(filas.length).toBeGreaterThanOrEqual(2);
    expect(filas.every((e) => e.flexWrap === 'wrap')).toBe(true);
  });

  it('300 sedes de muchos clientes con datos largos: agrupa, trunca y el conteo es correcto', async () => {
    sedes = Array.from({ length: 300 }, (_, i) => sedeExtrema(i + 1, (i % 120) + 1));
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await irA('tab-sedes');
    await vi.waitFor(() => expect(useAgendaStore.getState().sedesActivas.length).toBe(300));
    await flushMicrotasks();

    const texto = testRuntime.getTextContent();
    expect(texto).not.toMatch(/undefined|null|NaN/);
    expect(textosLargosSinTope()).toEqual([]);
    expect(texto).toMatch(/\d+ sedes/);
  });

  it('un cliente con una sola sede dice "1 sede" y una sede sin distrito no deja el " · " colgando', async () => {
    sedes = [sedeExtrema(1, 1, { distrito: '', sedeDireccion: 'Av. Solitaria 1' })];
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await irA('tab-sedes');
    await vi.waitFor(() => expect(useAgendaStore.getState().sedesActivas.length).toBe(1));
    await flushMicrotasks();
    const texto = testRuntime.getTextContent();
    expect(texto).toContain('1 sede');
    expect(texto).not.toContain('1 sedes');
    expect(texto).toContain('Av. Solitaria 1');
    expect(texto).not.toContain('Av. Solitaria 1 · ');
  });

  it('la búsqueda tolera tildes, ñ, emoji y escritura no latina; sin resultados muestra el vacío y no rompe con distrito nulo', async () => {
    sedes = [
      sedeExtrema(1, 2, { distrito: null }),
      sedeExtrema(2, 2, { sedeNombre: '日本支店', distrito: 'Ate' }),
    ];
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await irA('tab-sedes');
    await vi.waitFor(() => expect(useAgendaStore.getState().sedesActivas.length).toBe(2));
    await flushMicrotasks();

    const buscar = async (t: string) => {
      (testRuntime.getByTestId('input-buscar-sede').props.onChangeText as (v: string) => void)(t);
      await flushMicrotasks();
    };
    await buscar('NANDU');
    expect(testRuntime.getTextContent()).toContain('Ñandú');
    await buscar('東京');
    expect(testRuntime.getTextContent()).not.toContain('Sin sedes encontradas');
    await buscar('日本');
    expect(testRuntime.getTextContent()).toContain('日本支店');
    await buscar('🐀');
    expect(testRuntime.getTextContent()).not.toContain('Sin sedes encontradas');
    await buscar('zzz inexistente 💥');
    expect(testRuntime.getTextContent()).toContain('Sin sedes encontradas');
    expect(testRuntime.queryByTestId('boton-limpiar-busqueda-sede')).not.toBeNull();
  });

  it('agenda vacía y sedes vacías conservan su estado vacío', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await vi.waitFor(() => expect(testRuntime.getTextContent()).toContain('Sin visitas para hoy'));
    await irA('tab-sedes');
    expect(testRuntime.getTextContent()).toContain('Sin sedes encontradas');
  });

  it('servicios cerrados con textos enormes, sin fecha y 300 observados: trunca, sin "undefined" y el contador no desborda', async () => {
    cerrados = Array.from({ length: 300 }, (_, i) => ({
      id: uuid(8000 + i),
      servicioId: uuid(9000 + i),
      codigoInspeccion: LARGO,
      estado: 'OBSERVADO',
      versionSync: 1,
      fechaEjecucion: i === 0 ? undefined : '2026-01-01',
      horaInicio: null,
      horaFin: undefined,
      tecnicosParticipantes: [],
      puedeSolicitarCorreccion: true,
      clienteRazonSocial: LARGO,
      sedeNombre: LARGO,
      servicioTipo: LARGO,
    }));
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await irA('tab-cerrados');
    await vi.waitFor(() => expect(testRuntime.queryByTestId(`tarjeta-cerrado-${uuid(8000)}`)).not.toBeNull());
    await flushMicrotasks();

    const texto = testRuntime.getTextContent();
    expect(texto).not.toMatch(/undefined|null|NaN/);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('tab-cerrados'))).toBe('Cerrados99+ observados');
    expect(textosLargosSinTope()).toEqual([]);
  });

  it('sin cerrados muestra su estado vacío', async () => {
    testRuntime.render(AgendaScreen);
    await flushMicrotasks();
    await irA('tab-cerrados');
    await vi.waitFor(() => expect(testRuntime.getTextContent()).toContain('Sin servicios cerrados'));
  });
});
