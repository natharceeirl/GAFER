import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ImagenDelPlano, MapaVisita } from '@gafer/contracts';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));
vi.mock('../../../../shared/ui/selector-sistema', () => ({ abrirSelectorSistema: vi.fn(() => true) }));

import { claveEstacion, crearEstacionDrt } from '../../model/estaciones-drt';
import { construirEstacionesServidor, type EstacionMapa } from '../../model/mapa-estaciones';
import type { DatosPlanoMapa, PlanoMapa } from '../../model/mapa-murino.service';
import { TEXTO_PLANO_PENDIENTE, textoPlanoPendiente, TEXTO_PLANO_RECHAZADO, TEXTO_PLANO_VACIO } from './MapaPlanoPanel';
import { PasoEstacionesDrt, type PasoEstacionesDrtProps } from './pasos/PasoEstacionesDrt';

const PLANO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROYECTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const E1 = 'e1111111-1111-4111-8111-111111111111';
const E2 = 'e2222222-2222-4222-8222-222222222222';

const imagen: ImagenDelPlano = {
  version: 1,
  url: 'https://s3/img',
  contentType: 'image/jpeg',
  vigenteDesde: '2026-11-01',
  ubicaciones: [
    { estacionId: E1, posicion: { x: 0.2, y: 0.3 } },
    { estacionId: E2, posicion: { x: 0.8, y: 0.6 } },
  ],
};
const base = { posicion: { x: 0, y: 0 }, reubicadaDesde: null, instaladaEnVisita: false, reubicaciones: [], historial: [], consumosSeguidos: 0 };
const mapaVisita = {
  planoId: PLANO,
  visitaId: 'f1111111-1111-4111-8111-111111111111',
  fecha: '2026-11-01',
  estaciones: [
    { ...base, estacion: { id: E1, numero: 1, tipoEstacion: 'CEBO_RATICIDA', colorIcono: 'ROJO', colorAura: 'ROJO' } },
    { ...base, estacion: { id: E2, numero: 2, tipoEstacion: 'TRAMPA_MECANICA', colorIcono: 'VERDE', colorAura: 'SIN_COLOR' } },
  ],
  resumen: { estaciones: 2, circulos: 1, cuadrados: 1, icono: {}, aura: {}, desde: '2026-11-01', hasta: '2026-11-01' },
  irradiacion: [],
  imagen: null,
} as unknown as MapaVisita;
const servidor = construirEstacionesServidor(mapaVisita, imagen);

const planoServidor: PlanoMapa = {
  id: PLANO,
  nombre: 'Almacén',
  pendiente: false,
  servidor: { id: PLANO, proyectoId: PROYECTO, nombre: 'Almacén', puntos: [], cerrado: true, imagen },
};
const datos: Record<string, DatosPlanoMapa> = { [PLANO]: { imagenUri: 'file:///planos/a.jpg', estaciones: servidor, desactualizado: false } };

/** Clave (plano y número) de una estación del plano de prueba. */
const clave = (numero: number) => claveEstacion({ planoId: PLANO, numero });

function props(extra: Partial<PasoEstacionesDrtProps> = {}, estaciones: EstacionMapa[] = []) {
  const mapa = {
    planos: [planoServidor],
    datos,
    cargandoDatos: false,
    errorPlano: null,
    onCargarDatos: vi.fn(),
    onCrearPlano: vi.fn(async () => null),
    onUbicar: vi.fn(),
    onCrearEstacion: vi.fn(),
    onVincular: vi.fn(),
  };
  const p: PasoEstacionesDrtProps = {
    primeraVisita: false,
    estaciones,
    bloqueada: false,
    estacionSeleccionada: estaciones[0] ? claveEstacion(estaciones[0]) : null,
    estacionActiva: estaciones[0] ?? null,
    vecinas: { anterior: null, siguiente: null },
    faltantesPorEstacion: new Map(),
    mensajesEstacionActiva: [],
    resumenEstaciones: { total: estaciones.length, intactas: 0, conConsumo: 0, sinAcceso: 0, extraviadas: 0, incompletas: 0 },
    planos: [{ id: PLANO, nombre: 'Almacén' }],
    planosDesactualizados: false,
    cantidadAgregar: 1,
    mapa,
    accionesEstacion: new Proxy({}, { get: () => vi.fn() }) as never,
    onTogglePrimeraVisita: vi.fn(),
    onSeleccionarEstacion: vi.fn(),
    onCambiarCantidadAgregar: vi.fn(),
    onAgregarEstaciones: vi.fn(),
    onCopiarCeboATodas: vi.fn(),
    onLayoutCuerpo: vi.fn(),
    onLayoutTarjeta: vi.fn(),
    ...extra,
  };
  return p;
}

const estacion = (numero: number): EstacionMapa => ({
  ...crearEstacionDrt(numero, { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L', vencimiento: '2027-01-01', estadoFisico: 'BUENAS_CONDICIONES' }),
  planoId: PLANO,
});

/** Visor de 400x380: la imagen 1000x500 queda en x 0, y 90, 400x200. */
function medirVisor() {
  (testRuntime.getByTestId('mapa-visor').props.onLayout as (e: unknown) => void)({ nativeEvent: { layout: { width: 400, height: 380 } } });
}
const toque = (x: number, y: number) => ({ nativeEvent: { touches: [{ locationX: x, locationY: y }] } });
function tocar(x: number, y: number) {
  const v = testRuntime.getByTestId('mapa-visor').props;
  (v.onPanResponderGrant as (e: unknown) => void)(toque(x, y));
  (v.onPanResponderRelease as () => void)();
}
const operacionesPicture = () =>
  testRuntime
    .findAll((n) => n.type === 'SkiaPicture')
    .flatMap((nodo) => (nodo.props.picture as { operaciones: { tipo: string; color?: string; estilo?: number }[] } | undefined)?.operaciones ?? []);

describe('texto del plano pendiente', () => {
  it('sin señal no repite el error de conexión; otro motivo sí se muestra', () => {
    expect(textoPlanoPendiente('No se pudo conectar para crear el plano en http://10.0.2.2:3000')).toBe(TEXTO_PLANO_PENDIENTE);
    expect(textoPlanoPendiente(null)).toBe(TEXTO_PLANO_PENDIENTE);
    expect(textoPlanoPendiente('Imagen demasiado grande')).toContain('se reintentará: Imagen demasiado grande');
  });
});

describe('Vista Plano del paso de estaciones (Mapa Murino)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    testRuntime.unmount();
    vi.useRealTimers();
  });

  it('sin planos muestra el estado vacío con la indicación y el formulario de nuevo plano', () => {
    const p = props();
    testRuntime.render(PasoEstacionesDrt, { ...p, mapa: { ...p.mapa!, planos: [], datos: {} } });
    // Sin planos el paso arranca en Lista; la vista Plano explica cómo empezar.
    expect(testRuntime.queryByTestId('mapa-vacio')).toBeNull();
    (testRuntime.getByTestId('vista-estaciones-plano').props.onPress as () => void)();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('mapa-vacio'))).toBe(TEXTO_PLANO_VACIO);
    expect(testRuntime.getByTestId('mapa-plano-camara')).toBeDefined();
    expect(testRuntime.getByTestId('mapa-plano-galeria')).toBeDefined();
    // Todavía sin plano elegido: no hay lienzo.
    expect(testRuntime.queryByTestId('mapa-visor')).toBeNull();
  });

  it('con planos arranca en Plano, dibuja una marca por estación y permite volver a la Lista', () => {
    const p = props();
    testRuntime.render(PasoEstacionesDrt, p);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('mapa-resumen'))).toBe('2 estaciones en el plano');
    expect(p.mapa!.onCargarDatos).toHaveBeenCalledWith(planoServidor);
    medirVisor();
    const ops = operacionesPicture();
    expect(ops.filter((o) => o.tipo === 'texto')).toHaveLength(2); // el número de cada estación
    // Leyenda de GAFER: por estación, un triángulo (relleno + contorno) y un círculo inscrito (relleno + contorno).
    // El aura ya no es un halo del marcador: va en el mapa de calor, debajo.
    expect(ops.filter((o) => o.tipo === 'ruta')).toHaveLength(4);
    expect(ops.filter((o) => o.tipo === 'circulo')).toHaveLength(4);
    // El aura roja de la estación 1 tiñe el plano: una imagen del campo con píxeles visibles.
    const calor = testRuntime.findAll((n) => n.type === 'SkiaImage' && Boolean((n.props.image as { bytes?: Uint8Array } | null)?.bytes));
    expect(calor).toHaveLength(1);
    const pixeles = (calor[0].props.image as { bytes: Uint8Array }).bytes;
    expect(pixeles.some((v, i) => i % 4 === 3 && v > 0)).toBe(true);
    expect(ops.filter((o) => o.tipo === 'rect')).toHaveLength(0);
    // Sin tipo ni estado del servidor: el triángulo sale de la forma anterior y el círculo del color del ícono.
    const rellenos = ops.filter((o) => o.estilo === 0);
    expect(rellenos.filter((o) => o.tipo === 'ruta').map((o) => o.color)).toEqual(['#d32f2f', '#8a8f98']);

    (testRuntime.getByTestId('vista-estaciones-lista').props.onPress as () => void)();
    expect(testRuntime.queryByTestId('mapa-visor')).toBeNull();
  });

  it('tocar una estación del borrador abre su tarjeta (la selecciona)', () => {
    const e1 = estacion(1);
    const p = props({}, [e1]);
    testRuntime.render(PasoEstacionesDrt, p);
    medirVisor();
    expect(testRuntime.getByTestId('estacion-card-1')).toBeDefined();

    tocar(80, 150); // estación 1: (0.2, 0.3) -> (80, 90 + 60)
    expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(1));
    expect(p.mapa!.onVincular).not.toHaveBeenCalled();
    expect(p.mapa!.onUbicar).not.toHaveBeenCalled();
  });

  it('tocar una estación que solo está en el servidor la suma a la visita y abre su tarjeta', () => {
    const p = props({}, [estacion(1)]);
    testRuntime.render(PasoEstacionesDrt, p);
    medirVisor();
    tocar(320, 210); // estación 2: (0.8, 0.6) -> (320, 90 + 120)
    expect(p.mapa!.onVincular).toHaveBeenCalledWith(PLANO, [expect.objectContaining({ numero: 2, estacionId: E2 })]);
    expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(2));
  });

  it('tocar el plano vacío ubica la siguiente estación sin posición, con coordenadas normalizadas', () => {
    const p = props({}, [estacion(1), estacion(3)]);
    testRuntime.render(PasoEstacionesDrt, p);
    medirVisor();
    expect(testRuntime.getTextContent(testRuntime.getByTestId('mapa-ayuda'))).toMatch(/ubicar la estación 3/);
    tocar(200, 190); // (200/400, (190-90)/200)
    expect(p.mapa!.onUbicar).toHaveBeenCalledWith(clave(3), PLANO, { x: 0.5, y: 0.5 }, servidor);
    expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(3));
  });

  it('con todas ubicadas, tocar vacío ofrece estación nueva (cuatro tipos de dispositivo) con el siguiente número libre', () => {
    const p = props({}, [estacion(1), estacion(2)]);
    testRuntime.render(PasoEstacionesDrt, p);
    medirVisor();
    tocar(40, 120);
    expect(testRuntime.getByTestId('mapa-nueva-estacion')).toBeDefined();
    for (const [tipo, texto] of [
      ['CEBO_RATICIDA', 'Cebo raticida'],
      ['TRAMPA_GOMA', 'Trampa de goma'],
      ['TRAMPA_GOLPE', 'Trampa de golpe'],
      ['TRAMPA_CAPTURA', 'Trampa de captura'],
    ] as const) {
      expect(testRuntime.getTextContent(testRuntime.getByTestId(`mapa-nueva-tipo-${tipo}`))).toBe(texto);
    }
    expect(testRuntime.queryByTestId('mapa-nueva-tipo-TRAMPA_MECANICA')).toBeNull();
    (testRuntime.getByTestId('mapa-nueva-tipo-TRAMPA_GOLPE').props.onPress as () => void)();
    expect(p.mapa!.onCrearEstacion).toHaveBeenCalledWith({
      numero: 3,
      tipoDispositivo: 'TRAMPA_GOLPE',
      planoId: PLANO,
      posicion: { x: 0.1, y: 0.15 },
    });
    expect(testRuntime.queryByTestId('mapa-nueva-estacion')).toBeNull();
  });

  it('pulsación larga y arrastre mueve la estación, con aviso y deshacer', () => {
    const p = props({}, [estacion(1)]);
    testRuntime.render(PasoEstacionesDrt, p);
    medirVisor();
    const v = testRuntime.getByTestId('mapa-visor').props;
    (v.onPanResponderGrant as (e: unknown) => void)(toque(80, 150));
    vi.advanceTimersByTime(500);
    (v.onPanResponderMove as (e: unknown, s: unknown) => void)(toque(200, 190), { dx: 120, dy: 40 });
    (v.onPanResponderRelease as () => void)();

    expect(p.mapa!.onUbicar).toHaveBeenCalledWith(clave(1), PLANO, { x: 0.5, y: 0.5 }, servidor);
    expect(testRuntime.getTextContent(testRuntime.getByTestId('mapa-aviso'))).toContain('Estación 1 movida');

    (testRuntime.getByTestId('mapa-deshacer').props.onPress as () => void)();
    expect(p.mapa!.onUbicar).toHaveBeenLastCalledWith(clave(1), PLANO, { x: 0.2, y: 0.3 }, servidor);
  });

  it('un arrastre sin pulsación larga desplaza el plano y no mueve ninguna estación', () => {
    const p = props({}, [estacion(1)]);
    testRuntime.render(PasoEstacionesDrt, p);
    medirVisor();
    const v = testRuntime.getByTestId('mapa-visor').props;
    (v.onPanResponderGrant as (e: unknown) => void)(toque(80, 150));
    (v.onPanResponderMove as (e: unknown, s: unknown) => void)(toque(150, 150), { dx: 70, dy: 0 });
    (v.onPanResponderRelease as () => void)();
    expect(p.mapa!.onUbicar).not.toHaveBeenCalled();
    expect(p.onSeleccionarEstacion).not.toHaveBeenCalled();
  });

  it('muestra "Plano pendiente de subir" para un plano creado en el teléfono', () => {
    const p = props();
    const local: PlanoMapa = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      nombre: 'Patio',
      pendiente: true,
      local: {
        id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        proyectoId: PROYECTO,
        nombre: 'Patio',
        imagenRuta: 'planos/locales/d.jpg',
        ancho: 10,
        alto: 10,
        estado: 'PENDIENTE_CREAR',
        claveSubida: null,
        intentos: 0,
        ultimoError: null,
        creadoEn: '2026-11-30T10:00:00.000Z',
      },
    };
    testRuntime.render(PasoEstacionesDrt, { ...p, mapa: { ...p.mapa!, planos: [local], datos: { [local.id]: { imagenUri: 'file:///d.jpg', estaciones: [], desactualizado: false } } } });
    expect(testRuntime.getTextContent(testRuntime.getByTestId('mapa-plano-pendiente'))).toContain(TEXTO_PLANO_PENDIENTE);
  });

  it('un plano rechazado por el servidor muestra el motivo en vez de "pendiente de subir"', () => {
    const p = props();
    const id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const rechazado: PlanoMapa = {
      id,
      nombre: 'Patio',
      pendiente: false,
      local: {
        id,
        proyectoId: PROYECTO,
        nombre: 'Patio',
        imagenRuta: 'planos/locales/e.jpg',
        ancho: 10,
        alto: 10,
        estado: 'ERROR_DEFINITIVO',
        claveSubida: null,
        intentos: 1,
        ultimoError: 'Sin servicio activo',
        creadoEn: '2026-11-30T10:00:00.000Z',
      },
    };
    testRuntime.render(PasoEstacionesDrt, { ...p, mapa: { ...p.mapa!, planos: [rechazado], datos: { [id]: { imagenUri: 'file:///e.jpg', estaciones: [], desactualizado: false } } } });
    expect(testRuntime.getTextContent(testRuntime.getByTestId('mapa-plano-error'))).toContain(`${TEXTO_PLANO_RECHAZADO}: Sin servicio activo`);
    expect(testRuntime.queryByTestId('mapa-plano-pendiente')).toBeNull();
  });

  it('un plano rechazado ofrece renombrarlo y reintentar (la foto local se conserva)', async () => {
    const p = props();
    const id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const rechazado: PlanoMapa = {
      id,
      nombre: 'Patio',
      pendiente: false,
      local: {
        id,
        proyectoId: PROYECTO,
        nombre: 'Patio',
        imagenRuta: 'planos/locales/e.jpg',
        ancho: 10,
        alto: 10,
        estado: 'ERROR_DEFINITIVO',
        claveSubida: null,
        intentos: 1,
        ultimoError: 'Ya existe un plano con ese nombre en el proyecto',
        creadoEn: '2026-11-30T10:00:00.000Z',
      },
    };
    const onReintentarPlano = vi.fn(async () => undefined);
    testRuntime.render(PasoEstacionesDrt, {
      ...p,
      mapa: { ...p.mapa!, planos: [rechazado], datos: { [id]: { imagenUri: 'file:///e.jpg', estaciones: [], desactualizado: false } }, onReintentarPlano },
    });
    expect(testRuntime.getByTestId('mapa-plano-renombrar').props.value).toBe('Patio');
    (testRuntime.getByTestId('mapa-plano-renombrar').props.onChangeText as (t: string) => void)('Patio norte');
    await (testRuntime.getByTestId('mapa-plano-reintentar').props.onPress as () => Promise<void>)();
    expect(onReintentarPlano).toHaveBeenCalledWith(id, 'Patio norte');
  });

  it('visita bloqueada: se puede abrir una estación pero no colocar ni mover', () => {
    const p = props({ bloqueada: true }, [estacion(1), estacion(3)]);
    testRuntime.render(PasoEstacionesDrt, p);
    medirVisor();
    tocar(200, 190);
    expect(p.mapa!.onUbicar).not.toHaveBeenCalled();
    tocar(80, 150);
    expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(1));
    expect(testRuntime.queryByTestId('mapa-form-plano')).toBeNull();
  });
});
