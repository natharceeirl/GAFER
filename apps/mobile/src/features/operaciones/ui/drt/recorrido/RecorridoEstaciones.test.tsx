import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ImagenDelPlano, InspeccionRegistrada, MapaVisita } from '@gafer/contracts';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import React from 'react';
import type { RenderedNode } from '../../../../../test-utils/rn-test-harness';

const { testRuntime, rnTools } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../../test-utils/rn-test-harness');
  return { testRuntime: createReactTestRuntime(), rnTools: createReactNativeMock() };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => rnTools.rnMock);
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));
vi.mock('../../../../../shared/ui/selector-sistema', () => ({ abrirSelectorSistema: vi.fn(() => true) }));

import { claveEstacion, crearEstacionDrt } from '../../../model/estaciones-drt';
import { construirEstacionesServidor, type EstacionMapa } from '../../../model/mapa-estaciones';
import type { DatosPlanoMapa, PlanoMapa } from '../../../model/mapa-murino.service';
import { RecorridoEstaciones, type RecorridoEstacionesProps } from './RecorridoEstaciones';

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
const insp = (fecha: string, extra: Partial<InspeccionRegistrada> = {}): InspeccionRegistrada => ({ fecha, huboConsumo: false, ...extra });
const baseEstacion = { posicion: { x: 0, y: 0 }, reubicadaDesde: null, instaladaEnVisita: false, reubicaciones: [], consumosSeguidos: 0 };
const mapaVisita = (historial1: InspeccionRegistrada[] = []) =>
  ({
    planoId: PLANO,
    visitaId: 'f1111111-1111-4111-8111-111111111111',
    fecha: '2026-11-01',
    estaciones: [
      { ...baseEstacion, historial: historial1, estacion: { id: E1, numero: 1, tipoEstacion: 'CEBO_RATICIDA', colorIcono: 'ROJO', colorAura: 'ROJO' } },
      { ...baseEstacion, historial: [], estacion: { id: E2, numero: 2, tipoEstacion: 'TRAMPA_MECANICA', colorIcono: 'VERDE', colorAura: 'SIN_COLOR' } },
    ],
    resumen: { estaciones: 2, circulos: 1, cuadrados: 1, icono: {}, aura: {}, desde: '2026-11-01', hasta: '2026-11-01' },
    irradiacion: [],
    imagen: null,
  }) as unknown as MapaVisita;

const planoServidor: PlanoMapa = {
  id: PLANO,
  nombre: 'Almacén',
  pendiente: false,
  servidor: { id: PLANO, proyectoId: PROYECTO, nombre: 'Almacén', puntos: [], cerrado: true, imagen },
};
const servidorBase = construirEstacionesServidor(mapaVisita(), imagen);
const datosDe = (estaciones = servidorBase): Record<string, DatosPlanoMapa> => ({
  [PLANO]: { imagenUri: 'file:///planos/a.jpg', estaciones, desactualizado: false },
});

type Acciones = RecorridoEstacionesProps['accionesEstacion'];
const crearAcciones = () => ({
  cambiarDato: vi.fn(),
  cambiarEstado: vi.fn(),
  cambiarPorcentaje: vi.fn(),
  cambiarGramosBase: vi.fn(),
  cambiarEstadoFisico: vi.fn(),
  cambiarConsumo: vi.fn(),
  cambiarRepuesto: vi.fn(),
  cambiarNota: vi.fn(),
  cambiarPlano: vi.fn(),
  cambiarTipoDispositivo: vi.fn(),
});

/** Pendiente de un plano concreto. */
const pendienteEn = (numero: number, planoId: string): EstacionMapa => ({ ...crearEstacionDrt(numero, { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L', vencimiento: '2027-01-01' }), planoId });

/** Estación pendiente (sin estado físico registrado) o revisada (con él). */
const pendiente = (numero: number, extra: Partial<EstacionMapa> = {}): EstacionMapa => crearEstacionDrt(numero, { tipoCebo: 'BLOQUE_10G', cantidadGramos: 20, lote: 'L', vencimiento: '2027-01-01', ...extra });
const revisada = (numero: number, extra: Partial<EstacionMapa> = {}): EstacionMapa => pendiente(numero, { estadoFisico: 'BUENAS_CONDICIONES', ...extra });

/** Clave de una estación de `PLANO` (la numeración es por plano: la identidad es plano + número). */
const clave = (numero: number, planoId: string = PLANO) => claveEstacion({ planoId, numero });

function props(extra: Partial<RecorridoEstacionesProps> = {}, estacionesBase: EstacionMapa[] = [], mapaExtra: Partial<NonNullable<RecorridoEstacionesProps['mapa']>> = {}) {
  const acciones = crearAcciones();
  // Con planos, las estaciones de prueba sin plano nacen en el plano de prueba (como las que se crean sobre el mapa).
  const conPlanos = extra.mapa !== undefined || !('mapa' in extra);
  const estaciones = conPlanos ? estacionesBase.map((e) => ('planoId' in e ? e : { ...e, planoId: PLANO })) : estacionesBase;
  const p: RecorridoEstacionesProps = {
    primeraVisita: false,
    estaciones,
    bloqueada: false,
    estacionSeleccionada: estaciones[0] ? claveEstacion(estaciones[0]) : null,
    vecinas: { anterior: null, siguiente: null },
    faltantesPorEstacion: new Map(),
    mensajesEstacionActiva: [],
    mapa: {
      planos: [planoServidor],
      datos: datosDe(),
      cargandoDatos: false,
      errorPlano: null,
      onCargarDatos: vi.fn(),
      onCrearPlano: vi.fn(async () => null),
      onUbicar: vi.fn(),
      onCrearEstacion: vi.fn(),
      onVincular: vi.fn(),
      ...mapaExtra,
    },
    accionesEstacion: acciones as unknown as Acciones,
    onSeleccionarEstacion: vi.fn(),
    onDeseleccionarEstacion: vi.fn(),
    onAgregarEstacion: vi.fn(),
    onRetirarEstacion: vi.fn(),
    ...extra,
  };
  return { p, acciones };
}

const presionar = (testID: string) => (testRuntime.getByTestId(testID).props.onPress as () => void)();
/** Pasa a Editar con el lápiz de la barra. */
const entrarEditar = () => presionar('boton-editar');
const iconos = (testID: string) => testRuntime.getIconNames(testRuntime.getByTestId(testID));
const texto = (testID: string) => testRuntime.getTextContent(testRuntime.getByTestId(testID));
const descendientes = (n: RenderedNode): RenderedNode[] =>
  n.children.flatMap((c) => (typeof c === 'string' ? [] : [c, ...descendientes(c)]));

/** Visor de 400x380: la imagen 1000x500 queda en x 0, y 90, 400x200 (E1 en (80,150), E2 en (320,210)). */
function medirVisor() {
  (testRuntime.getByTestId('mapa-visor').props.onLayout as (e: unknown) => void)({ nativeEvent: { layout: { width: 400, height: 380 } } });
}
const toque = (x: number, y: number) => ({ nativeEvent: { touches: [{ locationX: x, locationY: y }] } });
const visorProps = () => testRuntime.getByTestId('mapa-visor').props;
function tocarMapa(x: number, y: number) {
  (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(x, y));
  (visorProps().onPanResponderRelease as () => void)();
}
const operacionesPicture = () =>
  testRuntime
    .findAll((n) => n.type === 'SkiaPicture')
    .flatMap((nodo) => (nodo.props.picture as { operaciones: { tipo: string; color?: string; estilo?: number }[] } | undefined)?.operaciones ?? []);

describe('Recorrido de estaciones', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
    vi.useRealTimers();
  });

  describe('layout adaptativo', () => {
    it('celular vertical: plano ~55 % del alto y panel debajo, sin ScrollView alrededor del plano', () => {
      rnTools.setWindowDimensions(400, 800);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('recorrido-columna')).not.toBeNull();
      expect(testRuntime.queryByTestId('recorrido-columnas')).toBeNull();
      const mapa = testRuntime.getByTestId('recorrido-zona-mapa');
      const panel = testRuntime.getByTestId('recorrido-zona-panel');
      expect((mapa.props.style as { flex: number }).flex).toBe(55);
      expect((panel.props.style as { flex: number }).flex).toBe(45);
      expect(descendientes(mapa).some((n) => n.type === 'ScrollView')).toBe(false);
      expect(descendientes(mapa).some((n) => n.props.testID === 'mapa-visor')).toBe(true);
      // El panel de la estación tiene su propio desplazamiento.
      expect(descendientes(panel).some((n) => n.type === 'ScrollView')).toBe(true);
    });

    it('tablet (>= 768 dp): plano a la izquierda (~60 %) y panel fijo a la derecha', () => {
      rnTools.setWindowDimensions(1024, 1366);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('recorrido-columnas')).not.toBeNull();
      expect(testRuntime.queryByTestId('recorrido-columna')).toBeNull();
      expect((testRuntime.getByTestId('recorrido-zona-mapa').props.style as { flex: number }).flex).toBe(6);
      expect((testRuntime.getByTestId('recorrido-zona-panel').props.style as { flex: number }).flex).toBe(4);
    });

    it('tablet: al abrir se ven todas las estaciones aunque haya una elegida; tras acercar, «Centrar» vuelve a mostrarlas', () => {
      rnTools.setWindowDimensions(1280, 800);
      const { p } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      // Sin acercar, cada estación responde en su lugar del plano completo.
      tocarMapa(320, 210);
      expect(p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(2));
      // El técnico acerca el plano: E1 ya no está donde estaba.
      for (let i = 0; i < 4; i += 1) presionar('mapa-zoom-mas');
      vi.mocked(p.onSeleccionarEstacion).mockClear();
      tocarMapa(80, 150);
      expect(p.onSeleccionarEstacion).not.toHaveBeenCalledWith(clave(1));
      presionar('mapa-centrar');
      tocarMapa(80, 150);
      expect(p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(1));
    });

    it('celular con la ficha abierta: «Centrar» va al lado contrario de la estación elegida', () => {
      rnTools.setWindowDimensions(411, 914);
      const lado = () => Object.assign({}, ...[testRuntime.getByTestId('mapa-controles').props.style].flat(5).filter(Boolean)) as { left?: number };
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1), pendiente(2)]).p);
      medirVisor();
      expect(lado().left).toBeUndefined();
      testRuntime.unmount();
      testRuntime.render(RecorridoEstaciones, props({ estacionSeleccionada: clave(2) }, [pendiente(1), pendiente(2)]).p);
      medirVisor();
      expect(lado().left).toBeDefined();
    });

    it('los botones del mapa van en columna si el plano deja libre el costado; si lo llena, en fila', () => {
      rnTools.setWindowDimensions(1280, 800);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      const direccion = () => Object.assign({}, ...[testRuntime.getByTestId('mapa-controles').props.style].flat(5).filter(Boolean)).flexDirection;
      medirVisor();
      expect(direccion()).toBe('row');
      (visorProps().onLayout as (e: unknown) => void)({ nativeEvent: { layout: { width: 760, height: 300 } } });
      expect(direccion()).toBe('column');
    });

    it('al agregar un plano, el motivo por el que falló la cámara se lee dentro del recuadro (H-033)', async () => {
      vi.useRealTimers();
      const abrir = () => { presionar('recorrido-plano-activo'); presionar('mapa-nuevo-plano'); };
      const error = 'Se requiere permiso de cámara para fotografiar el plano.';
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)], { errorPlano: error, onCrearPlano: vi.fn(async () => null) }).p);
      abrir();
      // Un error anterior a esta apertura no se muestra.
      expect(testRuntime.queryByTestId('mapa-form-plano-error')).toBeNull();
      (testRuntime.getByTestId('mapa-nombre-plano').props.onChangeText as (t: string) => void)('Almacén');
      presionar('mapa-plano-camara');
      await new Promise((listo) => setTimeout(listo, 0));
      expect(texto('mapa-form-plano-error')).toBe(error);
      presionar('mapa-plano-cancelar');
      abrir();
      expect(testRuntime.queryByTestId('mapa-form-plano-error')).toBeNull();
    });

    it('celular girado: botones solo con ícono y, en Editar, el tipo de estación en la misma fila (H-032)', () => {
      rnTools.setWindowDimensions(923, 411);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      for (const [id, etiqueta] of [['boton-vista', 'Ver como lista'], ['boton-editar', 'Editar plano'], ['boton-leyenda', 'Abrir la leyenda del mapa']]) {
        const boton = testRuntime.getByTestId(id);
        expect(boton.props.accessibilityLabel).toBe(etiqueta);
        expect(testRuntime.getTextContent(boton)).toBe('');
      }
      presionar('boton-editar');
      const fila = testRuntime.getByTestId('barra-editando');
      expect(descendientes(fila).some((n) => String(n.props.testID).startsWith('tipo-nuevo-'))).toBe(true);
      expect(descendientes(fila).some((n) => n.props.testID === 'modo-listo')).toBe(true);
      expect(testRuntime.queryByTestId('titulo-nueva-estacion')).toBeNull();
    });

    it('celular apaisado usa las dos columnas; 767 dp vertical sigue siendo celular', () => {
      rnTools.setWindowDimensions(800, 400);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('recorrido-columnas')).not.toBeNull();
      testRuntime.unmount();
      rnTools.setWindowDimensions(767, 1100);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('recorrido-columna')).not.toBeNull();
    });
  });

  describe('pulido en celular', () => {
    const ESTILO = (id: string) => testRuntime.getByTestId(id).props.style as Record<string, unknown>;

    it('barra: con 1 plano el menú solo ofrece "Agregar plano"; con 2 lista ambos con su avance', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId(`mapa-plano-${PLANO}`)).toBeNull();
      presionar('recorrido-plano-activo');
      expect(testRuntime.queryByTestId(`mapa-plano-${PLANO}`)).not.toBeNull();
      expect(testRuntime.queryByTestId('mapa-nuevo-plano')).not.toBeNull();
      testRuntime.unmount();
      const otro: PlanoMapa = { ...planoServidor, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', nombre: 'Patio' };
      const { p } = props({}, [revisada(1, { planoId: PLANO }), pendiente(2, { planoId: PLANO } as Partial<EstacionMapa>)]);
      testRuntime.render(RecorridoEstaciones, { ...p, mapa: { ...p.mapa!, planos: [planoServidor, otro] } });
      presionar('recorrido-plano-activo');
      expect(texto(`mapa-plano-${PLANO}`)).toContain('Almacén');
      expect(texto(`mapa-plano-${PLANO}`)).toContain('1/2');
      expect(texto(`mapa-plano-${otro.id}`)).toContain('Patio');
      expect(texto(`mapa-plano-${otro.id}`)).toContain('0/0');
      expect(iconos(`mapa-plano-${PLANO}`)).toEqual(['Check']);
      expect(iconos(`mapa-plano-${otro.id}`)).toEqual([]);
      expect(testRuntime.queryByTestId('mapa-nuevo-plano')).not.toBeNull();
    });

    it('barra: una sola fila de 48 dp; leyenda, vista y editar son iconos 48x48 con accessibilityLabel', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      const alto = (id: string) => {
        const st = testRuntime.getByTestId(id).props.style;
        return ((typeof st === 'function' ? (st as (a: unknown) => unknown[])({ pressed: false }) : st) as Record<string, unknown>[]).flat(5);
      };
      for (const [id, etiqueta, icono] of [
        ['boton-leyenda', 'Abrir la leyenda del mapa', 'Info'],
        ['boton-vista', 'Ver como lista', 'List'],
        ['boton-editar', 'Editar plano', 'Pencil'],
      ] as const) {
        expect(testRuntime.getByTestId(id).props.accessibilityLabel).toBe(etiqueta);
        expect(texto(id)).toBe('');
        expect(iconos(id)).toEqual([icono]);
        expect(alto(id).some((x) => x && x.width === 48 && x.height === 48)).toBe(true);
      }
      expect(texto('recorrido-avance')).toBe('0/1');
      expect(testRuntime.queryByTestId('modo-inspeccionar')).toBeNull();
      expect(testRuntime.queryByTestId('modo-listo')).toBeNull();
    });

    it('barra en tablet: los botones de vista y editar llevan texto además del ícono', () => {
      rnTools.setWindowDimensions(1024, 1366);
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), pendiente(2)]).p);
      expect(texto('boton-vista')).toBe('Lista');
      expect(texto('boton-editar')).toBe('Editar plano');
      expect(texto('recorrido-avance')).toBe('1/2 revisadas');
    });

    it('el botón de vista alterna Plano y Lista con el ícono del destino', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1)]).p);
      expect(testRuntime.queryByTestId('mapa-visor')).not.toBeNull();
      presionar('boton-vista');
      expect(testRuntime.queryByTestId('mapa-visor')).toBeNull();
      expect(testRuntime.queryByTestId('lista-recorrido')).not.toBeNull();
      expect(testRuntime.getByTestId('boton-vista').props.accessibilityLabel).toBe('Ver plano');
      expect(iconos('boton-vista')).toEqual(['Map']);
      expect(testRuntime.getByTestId('boton-editar').props.disabled).toBe(true);
      presionar('boton-vista');
      expect(testRuntime.queryByTestId('mapa-visor')).not.toBeNull();
      expect(iconos('boton-vista')).toEqual(['List']);
    });

    it('sin estación elegida: el plano ocupa todo el alto y el panel queda en una franja con "Siguiente pendiente"', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({ estacionSeleccionada: null }, [pendiente(1), pendiente(2)]).p);
      expect(ESTILO('recorrido-zona-mapa').flex).toBe(1);
      expect(ESTILO('recorrido-zona-panel').minHeight).toBe(48);
      const franja = testRuntime.getByTestId('recorrido-zona-panel');
      expect(descendientes(franja).some((n) => n.type === 'ScrollView')).toBe(false);
      expect(descendientes(franja).some((n) => n.props.testID === 'boton-siguiente-pendiente')).toBe(true);
    });

    it('con estación elegida: plano 55 % y panel 45 % con el botón fijo fuera del desplazamiento', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1), pendiente(2)]).p);
      expect(ESTILO('recorrido-zona-mapa').flex).toBe(55);
      expect(ESTILO('recorrido-zona-panel').flex).toBe(45);
      const scroll = descendientes(testRuntime.getByTestId('recorrido-zona-panel')).find((n) => n.type === 'ScrollView')!;
      expect(descendientes(scroll).some((n) => n.props.testID === 'boton-siguiente-pendiente')).toBe(false);
      expect(testRuntime.getByTestId('boton-siguiente-pendiente')).toBeDefined();
    });

    it('celular, Plano: ampliar la ficha la lleva a 70 % (plano 30 %), se mantiene al cambiar de estación y se reinicia al cambiar de vista', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.getByTestId('boton-ampliar-ficha').props.accessibilityLabel).toBe('Ampliar ficha');
      presionar('boton-ampliar-ficha');
      expect(ESTILO('recorrido-zona-panel').flex).toBe(70);
      expect(ESTILO('recorrido-zona-mapa').flex).toBe(30);
      expect(testRuntime.getByTestId('boton-ampliar-ficha').props.accessibilityLabel).toBe('Reducir ficha');
      presionar('boton-estacion-siguiente');
      expect(ESTILO('recorrido-zona-panel').flex).toBe(70);
      presionar('boton-ampliar-ficha');
      expect(ESTILO('recorrido-zona-panel').flex).toBe(45);
      presionar('boton-ampliar-ficha');
      presionar('boton-vista');
      presionar('boton-vista');
      expect(ESTILO('recorrido-zona-panel').flex).toBe(45);
    });

    it('tablet: la ficha no tiene botón de ampliar', () => {
      rnTools.setWindowDimensions(1024, 1366);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('boton-ampliar-ficha')).toBeNull();
    });

    it('sin estaciones en la vista Plano: el panel desaparece y el plano llena el paso', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({ estacionSeleccionada: null }, []).p);
      expect(testRuntime.queryByTestId('recorrido-zona-panel')).toBeNull();
      expect(ESTILO('recorrido-zona-mapa').flex).toBe(1);
    });

    it('controles de zoom: pila de botones-icono 48x48 con sus etiquetas', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({ estacionSeleccionada: null }, [pendiente(1)]).p);
      const esperado: [string, string, string][] = [
        ['mapa-zoom-mas', 'Acercar el plano', 'Plus'],
        ['mapa-zoom-menos', 'Alejar el plano', 'Minus'],
        ['mapa-centrar', 'Centrar el plano', 'Maximize'],
      ];
      for (const [id, etiqueta, icono] of esperado) {
        expect(testRuntime.getByTestId(id).props.accessibilityLabel).toBe(etiqueta);
        expect(texto(id)).toBe('');
        expect(iconos(id)).toEqual([icono]);
        const e = testRuntime.getByTestId(id).props.style as Record<string, unknown>;
        expect(e).toMatchObject({ width: 48, height: 48, backgroundColor: 'rgba(255, 255, 255, 0.9)' });
      }
    });

    it('celular con la ficha abierta: solo queda Centrar, para no tapar estaciones; en tableta siguen los tres', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('mapa-zoom-mas')).toBeNull();
      expect(testRuntime.queryByTestId('mapa-centrar')).not.toBeNull();
      rnTools.setWindowDimensions(1280, 800);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('mapa-zoom-mas')).not.toBeNull();
    });

    it('0 estaciones en Inspeccionar: píldora sobre el plano y "Empezar a ubicar estaciones" pasa a Editar', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({ estacionSeleccionada: null }, []).p);
      expect(texto('mapa-vacio')).toContain('Aún no hay estaciones');
      expect(testRuntime.queryByTestId('barra-editando')).toBeNull();
      presionar('mapa-empezar-ubicar');
      expect(testRuntime.queryByTestId('barra-editando')).not.toBeNull();
      expect(testRuntime.queryByTestId('mapa-vacio')).toBeNull();
      expect(testRuntime.queryByTestId('mapa-ayuda-editar')).toBeNull();
    });
  });

  describe('barra del recorrido: modo normal y Editar', () => {
    const otroPlano: PlanoMapa = { ...planoServidor, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', nombre: 'Patio' };

    it('modo normal: plano activo con su avance, avance total, vista, editar e info en la misma fila', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [revisada(1, { planoId: PLANO }), pendiente(2, { planoId: PLANO } as Partial<EstacionMapa>), pendienteEn(1, otroPlano.id)]);
      testRuntime.render(RecorridoEstaciones, { ...p, mapa: { ...p.mapa!, planos: [planoServidor, otroPlano] } });
      expect(texto('recorrido-avance')).toBe('1/3');
      expect(texto('recorrido-plano-activo')).toContain('Almacén');
      expect(texto('recorrido-plano-activo')).toContain('1/2');
      expect(testRuntime.queryByTestId('barra-editando')).toBeNull();
    });

    it('el avance no se repite: si el del plano es igual al total, el botón del plano no lo muestra', () => {
      rnTools.setWindowDimensions(360, 800);
      // Un solo plano: su avance es el total.
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), pendiente(2)]).p);
      expect(texto('recorrido-avance')).toBe('1/2');
      expect(texto('recorrido-plano-activo')).toContain('Almacén');
      expect(texto('recorrido-plano-activo')).not.toContain('1/2');
      expect(testRuntime.getByTestId('recorrido-plano-activo').props.accessibilityLabel).not.toContain('1/2');
    });

    it('el avance no se repite con varios planos si todas las estaciones están en el plano activo', () => {
      rnTools.setWindowDimensions(1024, 1366);
      const { p } = props({}, [revisada(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, { ...p, mapa: { ...p.mapa!, planos: [planoServidor, otroPlano] } });
      expect(texto('recorrido-avance')).toBe('1/2 revisadas');
      expect(texto('recorrido-plano-activo')).not.toContain('1/2');
    });

    it('con varios planos, elegir uno del menú lo cierra y lo deja activo', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [pendiente(1)]);
      testRuntime.render(RecorridoEstaciones, { ...p, mapa: { ...p.mapa!, planos: [planoServidor, otroPlano] } });
      expect(testRuntime.queryByTestId(`mapa-plano-${otroPlano.id}`)).toBeNull();
      presionar('recorrido-plano-activo');
      expect(testRuntime.queryByTestId(`mapa-plano-${otroPlano.id}`)).not.toBeNull();
      presionar(`mapa-plano-${otroPlano.id}`);
      expect(testRuntime.queryByTestId(`mapa-plano-${otroPlano.id}`)).toBeNull();
      expect(texto('recorrido-plano-activo')).toContain('Patio');
    });

    it('"Agregar plano" del menú cierra el menú y abre el modal de plano nuevo', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      presionar('recorrido-plano-activo');
      presionar('mapa-nuevo-plano');
      expect(testRuntime.queryByTestId('mapa-nuevo-plano')).toBeNull();
      expect(testRuntime.queryByTestId('mapa-nombre-plano')).not.toBeNull();
    });

    it('la info abre la leyenda', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      presionar('boton-leyenda');
      expect(testRuntime.findAll((n) => n.type === 'Modal').some((n) => n.props.visible === true)).toBe(true);
    });

    it('el lápiz transforma la fila ("Editando plano · nombre" y "Listo") y "Listo" vuelve a inspeccionar', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      presionar('boton-editar');
      expect(texto('barra-editando')).toContain('Editando plano · Almacén');
      expect(texto('modo-listo')).toContain('Listo');
      expect(testRuntime.queryByTestId('mapa-ayuda-editar')).toBeNull();
      expect(testRuntime.queryByTestId('boton-editar')).toBeNull();
      presionar('modo-listo');
      expect(testRuntime.queryByTestId('barra-editando')).toBeNull();
      expect(testRuntime.queryByTestId('boton-editar')).not.toBeNull();
      expect(testRuntime.queryByTestId('mapa-ayuda-editar')).toBeNull();
    });

    it('sin plano (solo Lista) no hay botón de vista', () => {
      rnTools.setWindowDimensions(411, 914);
      const r = props({}, [pendiente(1)]);
      testRuntime.render(RecorridoEstaciones, { ...r.p, mapa: { ...r.p.mapa!, planos: [], datos: {} } });
      expect(testRuntime.queryByTestId('boton-vista')).toBeNull();
      expect(testRuntime.getByTestId('boton-editar').props.disabled).toBe(true);
      // Sin planos, el botón de planta solo sirve para agregar uno.
      expect(texto('recorrido-plano-activo')).toContain('Agregar plano');
    });
  });

  describe('celular: Editar no elige la estación recién creada', () => {
    it('el plano llena todo el alto y la ayuda distingue crear de editar', () => {
      rnTools.setWindowDimensions(411, 914);
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), revisada(2)]).p);
      entrarEditar();
      expect(testRuntime.queryByTestId('recorrido-zona-panel')).toBeNull();
      expect((testRuntime.getByTestId('recorrido-zona-mapa').props.style as { flex: number }).flex).toBe(1);
      expect(texto('titulo-nueva-estacion')).toBe('Tocar el plano crea:');
      expect(testRuntime.queryByTestId('mapa-ayuda-editar')).toBeNull();
    });

    it('crear estaciones seguidas deja la nueva activa sin abrir el panel y el aviso es una píldora baja a la izquierda', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      tocarMapa(40, 120);
      tocarMapa(200, 190);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(2);
      for (const llamada of (p.mapa!.onCrearEstacion as ReturnType<typeof vi.fn>).mock.calls) expect(llamada[0].seleccionar).toBe(true);
      expect(testRuntime.queryByTestId('recorrido-zona-panel')).toBeNull();
      // La zona del aviso va encima de la fila horizontal de controles de zoom (38 dp + margen).
      const zona = testRuntime.getByTestId('mapa-aviso-zona').props.style as Record<string, unknown>;
      expect(zona).toMatchObject({ position: 'absolute' });
      expect(zona.left).toBeDefined();
      expect(zona.bottom as number).toBeGreaterThanOrEqual(48);
      // El aviso no se traga el toque que crea la siguiente estación debajo de él; solo su botón responde.
      expect(testRuntime.getByTestId('mapa-aviso').props.pointerEvents).toBe('box-none');
      expect(descendientes(testRuntime.getByTestId('mapa-aviso')).filter((n) => n.props.pointerEvents === 'none')).toHaveLength(1);
    });

    it('el aviso con Deshacer (solo tras "+ N", sin franja) cabe en el ancho: texto de 2 líneas que se encoge y botón de 48 dp dentro de la píldora', () => {
      rnTools.setWindowDimensions(360, 800);
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('boton-vista');
      presionar('boton-agregar-estacion');
      medirVisor();
      tocarMapa(40, 120);
      const aviso = testRuntime.getByTestId('mapa-aviso');
      const pildora = aviso.props.style as Record<string, unknown>;
      // La píldora se encoge con el ancho de su zona (no tiene ancho fijo ni porcentaje que la desborde).
      expect(pildora.flexShrink).toBe(1);
      expect(pildora.maxWidth).toBeUndefined();
      const textoAviso = descendientes(aviso).find((n) => n.props.numberOfLines !== undefined)!;
      expect(textoAviso.props.numberOfLines).toBe(2);
      expect(textoAviso.props.style).toMatchObject({ flexShrink: 1, minWidth: 0 });
      const boton = testRuntime.getByTestId('mapa-deshacer');
      // El botón es hijo directo de la píldora, no se encoge y mide al menos 48 dp.
      expect(aviso.children).toContain(boton);
      expect(boton.props.style).toMatchObject({ flexShrink: 0, minHeight: 48 });
    });

    it('en tablet la estación creada sí se elige (el panel fijo la necesita)', () => {
      rnTools.setWindowDimensions(1024, 1366);
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      tocarMapa(40, 120);
      expect((p.mapa!.onCrearEstacion as ReturnType<typeof vi.fn>).mock.calls[0][0].seleccionar).toBe(true);
      expect(testRuntime.queryByTestId('recorrido-zona-panel')).not.toBeNull();
    });
  });

  describe('Editar: los tipos de estación nueva y seleccionada son independientes', () => {
    it('elegir goma con una estación activa solo cambia la próxima estación', () => {
      rnTools.setWindowDimensions(411, 914);
      // La estación recién creada queda activa (la creación pide seleccionarla); aquí ya figura como activa.
      const { p, acciones } = props({ estacionSeleccionada: clave(2) }, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      presionar('tipo-nuevo-TRAMPA_GOMA');
      expect(acciones.cambiarTipoDispositivo).not.toHaveBeenCalled();
      expect(testRuntime.queryByTestId('editar-deshacer')).toBeNull();
      tocarMapa(40, 120);
      expect(p.mapa!.onCrearEstacion).toHaveBeenLastCalledWith(expect.objectContaining({ numero: 3, tipoDispositivo: 'TRAMPA_GOMA', seleccionar: true }));
    });

    it('sin estación activa solo cambia el tipo de la siguiente', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p, acciones } = props({ estacionSeleccionada: null }, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      presionar('tipo-nuevo-TRAMPA_GOMA');
      expect(acciones.cambiarTipoDispositivo).not.toHaveBeenCalled();
      tocarMapa(40, 120);
      expect(p.mapa!.onCrearEstacion).toHaveBeenLastCalledWith(expect.objectContaining({ tipoDispositivo: 'TRAMPA_GOMA' }));
    });

    it('tocar un marcador abre la ficha y editar allí cambia solo la estación seleccionada', () => {
      rnTools.setWindowDimensions(411, 914);
      const otra = pendienteEn(1, 'otro-plano');
      const { p, acciones } = props({ estacionSeleccionada: clave(1) }, [revisada(1), otra]);
      testRuntime.render(RecorridoEstaciones, p);
      entrarEditar();
      medirVisor();
      tocarMapa(80, 150);
      expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(1));
      expect(texto('panel-editar-estacion')).toContain('Tipo de esta estación');
      presionar('chip-estacion-dispositivo-1-TRAMPA_GOMA');
      expect(acciones.cambiarTipoDispositivo).toHaveBeenCalledTimes(1);
      expect(acciones.cambiarTipoDispositivo).toHaveBeenCalledWith(clave(1), 'TRAMPA_GOMA');
      expect(testRuntime.getByTestId('tipo-nuevo-CEBO_RATICIDA').props.accessibilityState).toMatchObject({ selected: true });
    });

    it('la ficha en Editar ofrece retirar la estación y pide confirmación', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.queryByTestId('panel-editar-estacion')).toBeNull();
      entrarEditar();
      medirVisor();
      tocarMapa(80, 150);

      const boton = testRuntime.getByTestId('boton-retirar-estacion-1');
      expect(descendientes(testRuntime.getByTestId('panel-editar-estacion'))).toContain(boton);
      expect(texto('boton-retirar-estacion-1')).toBe('Retirar estación');
      presionar('boton-retirar-estacion-1');
      expect(p.onRetirarEstacion).not.toHaveBeenCalled();
      const [titulo, , botones] = rnTools.alertMock.mock.calls[0];
      expect(titulo).toBe('Retirar estación 1');
      botones!.find((b) => b.text === 'Retirar')!.onPress!();
      expect(p.onRetirarEstacion).toHaveBeenCalledWith(clave(1), true);
    });

    it('en tablet deshabilita el retiro de una estación sin plano aunque el plano activo tenga ese número', () => {
      rnTools.setWindowDimensions(1024, 1366);
      const est = { ...revisada(1), planoId: undefined };
      testRuntime.render(RecorridoEstaciones, props({}, [est]).p);
      entrarEditar();
      const boton = testRuntime.getByTestId('boton-retirar-estacion-1');
      expect(boton.props.disabled).toBe(true);
      expect(boton.props.onPress).toBeUndefined();
    });
  });

  describe('"+ N" de la Lista crea una sola estación', () => {
    it('crea una sola, vuelve a Inspeccionar con la estación elegida y un segundo toque no crea otra', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('boton-vista');
      presionar('boton-agregar-estacion');
      medirVisor();
      expect(texto('mapa-ayuda-editar')).toBe('Toque el plano donde va la estación 3');
      tocarMapa(40, 120);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(1);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledWith(expect.objectContaining({ numero: 3, seleccionar: true }));
      expect(texto('mapa-aviso')).toContain('Estación 3 creada. Para agregar varias, use ✎ Editar');
      expect(testRuntime.queryByTestId('barra-editando')).toBeNull();
      tocarMapa(200, 190);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(1);
    });

    it('con el lápiz, dos toques crean dos estaciones', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      tocarMapa(40, 120);
      tocarMapa(200, 190);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(2);
      expect(testRuntime.queryByTestId('barra-editando')).not.toBeNull();
    });
  });

  describe('sin pendientes: "Continuar a Insumos"', () => {
    it('el botón fijo avanza al paso siguiente del formulario', () => {
      const onContinuar = vi.fn();
      const { p } = props({ onContinuar }, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, { ...p, estacionSeleccionada: null });
      expect(texto('boton-siguiente-pendiente')).toContain('Continuar a Insumos');
      expect(testRuntime.getByTestId('boton-siguiente-pendiente').props.accessibilityLabel).toBe(
        'Todas las estaciones están revisadas. Continuar al paso Insumos',
      );
      presionar('boton-siguiente-pendiente');
      expect(onContinuar).toHaveBeenCalledTimes(1);
    });

    it('con pendientes sigue siendo "Siguiente pendiente" y no continúa', () => {
      const onContinuar = vi.fn();
      const { p } = props({ onContinuar, estacionSeleccionada: null }, [pendiente(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('boton-siguiente-pendiente')).toContain('Faltan 1 · Siguiente');
      presionar('boton-siguiente-pendiente');
      expect(onContinuar).not.toHaveBeenCalled();
    });
  });

  describe('modo Inspeccionar (por defecto)', () => {
    it('tocar una estación la selecciona; tocar un vacío, arrastrar y mantener pulsado no cambian nada', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      expect(testRuntime.queryByTestId('barra-editando')).toBeNull();

      tocarMapa(80, 150);
      expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(1));

      tocarMapa(200, 190); // vacío: en celular suelta la estación elegida, pero no crea ni mueve nada
      expect(p.onDeseleccionarEstacion).toHaveBeenCalledTimes(1);
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
      expect(p.mapa!.onUbicar).not.toHaveBeenCalled();

      // Arrastrar una estación desplaza el plano, no la mueve.
      (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(80, 150));
      (visorProps().onPanResponderMove as (e: unknown, s: unknown) => void)(toque(200, 190), { dx: 120, dy: 40 });
      (visorProps().onPanResponderRelease as () => void)();
      expect(p.mapa!.onUbicar).not.toHaveBeenCalled();

      // Mantener pulsada una estación no ofrece retirarla.
      (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(80, 150));
      vi.advanceTimersByTime(600);
      (visorProps().onPanResponderRelease as () => void)();
      expect(rnTools.alertMock).not.toHaveBeenCalled();
      expect(p.onRetirarEstacion).not.toHaveBeenCalled();
    });

    it('un toque antes de medir el visor no suelta la estación elegida ni cuenta como toque en vacío', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      // Recién entrado al paso: el lienzo aún no tiene su tamaño; el plano todavía no es el que se verá.
      tocarMapa(200, 190);
      expect(p.onDeseleccionarEstacion).not.toHaveBeenCalled();
      expect(p.onSeleccionarEstacion).not.toHaveBeenCalled();
      // Ya medido, el mismo toque se resuelve con normalidad.
      medirVisor();
      tocarMapa(80, 150);
      expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(1));
      tocarMapa(200, 190);
      expect(p.onDeseleccionarEstacion).toHaveBeenCalledTimes(1);
    });

    it('no muestra el selector de tipo de dispositivo hasta entrar en Editar plano', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), revisada(2)]).p);
      expect(testRuntime.queryByTestId('tipo-nuevo-CEBO_RATICIDA')).toBeNull();
    });
  });

  describe('modo Editar plano', () => {
    it('un toque antes de medir el visor no crea una estación en un lugar que no es del plano', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      entrarEditar();
      tocarMapa(200, 190);
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
      medirVisor();
      tocarMapa(200, 190);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(1);
    });

    it('tocar un vacío crea en el acto la siguiente estación con el tipo elegido, con aviso y Deshacer', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      for (const t of ['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA'] as const) {
        expect(texto(`tipo-nuevo-${t}`)).toContain(LEYENDA_TIPO_DISPOSITIVO[t].texto);
      }
      expect(testRuntime.queryByTestId('tipo-nuevo-TRAMPA_SIN_ESPECIFICAR')).toBeNull();
      presionar('tipo-nuevo-TRAMPA_GOLPE');
      medirVisor();

      tocarMapa(40, 120); // vacío: (0.1, 0.15)
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledWith({
        numero: 3,
        tipoDispositivo: 'TRAMPA_GOLPE',
        planoId: PLANO,
        posicion: { x: 0.1, y: 0.15 },
        estadoFisico: 'BUENAS_CONDICIONES',
        seleccionar: true, // queda activa con el panel cerrado
      });
      expect(texto('mapa-aviso')).toContain('Estación 3 creada');

      // El tipo elegido queda fijo para la siguiente.
      tocarMapa(200, 190);
      expect(p.mapa!.onCrearEstacion).toHaveBeenLastCalledWith(expect.objectContaining({ tipoDispositivo: 'TRAMPA_GOLPE' }));
      // En Editar, deshacer vive en la franja: el aviso es solo texto.
      expect(testRuntime.queryByTestId('mapa-deshacer')).toBeNull();
      expect(testRuntime.queryByTestId('editar-deshacer')).not.toBeNull();
    });

    it('con la estación elegida sin lugar en el plano, el toque se lo da en vez de crear otra', () => {
      const { p } = props({}, [revisada(7)]);
      testRuntime.render(RecorridoEstaciones, { ...p, mapa: { ...p.mapa!, datos: datosDe([]) } });
      medirVisor();
      entrarEditar();
      medirVisor();
      expect(texto('mapa-ayuda-editar')).toContain('ubicar la estación 7');
      tocarMapa(200, 190);
      expect(p.mapa!.onUbicar).toHaveBeenCalledWith(clave(7), PLANO, { x: 0.5, y: 0.5 }, []);
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
    });

    it('una estación sin plano cuyo número ya existe en el plano se renumera al ubicarla y el aviso lo dice', () => {
      // Almacén ya tiene la 1 y la 2 (servidor); la 2 sin plano pide lugar.
      const sinPlano = { ...revisada(2), planoId: undefined } as EstacionMapa;
      const { p } = props({ estacionSeleccionada: claveEstacion({ numero: 2 }) }, [sinPlano]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      tocarMapa(200, 190);
      expect(p.mapa!.onUbicar).toHaveBeenCalledWith(claveEstacion({ numero: 2 }), PLANO, { x: 0.5, y: 0.5 }, servidorBase);
      expect(texto('mapa-aviso')).toContain('Estación 2 ubicada como 3 en Almacén');
    });

    it('arrastrar una estación la mueve sin pulsación larga, con aviso y Deshacer', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();

      (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(80, 150));
      (visorProps().onPanResponderMove as (e: unknown, s: unknown) => void)(toque(200, 190), { dx: 120, dy: 40 });
      (visorProps().onPanResponderRelease as () => void)();
      expect(p.mapa!.onUbicar).toHaveBeenCalledWith(clave(1), PLANO, { x: 0.5, y: 0.5 }, servidorBase);
      expect(texto('mapa-aviso')).toContain('Estación 1 movida');

      expect(testRuntime.queryByTestId('mapa-deshacer')).toBeNull();
      presionar('editar-deshacer');
      expect(p.mapa!.onUbicar).toHaveBeenLastCalledWith(clave(1), PLANO, { x: 0.2, y: 0.3 }, servidorBase);
    });

    it('arrastrar el fondo desplaza el plano y no mueve nada', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(200, 190));
      (visorProps().onPanResponderMove as (e: unknown, s: unknown) => void)(toque(260, 190), { dx: 60, dy: 0 });
      (visorProps().onPanResponderRelease as () => void)();
      expect(p.mapa!.onUbicar).not.toHaveBeenCalled();
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
    });

    it('mantener pulsada una estación abre la confirmación "Retirar estación N"', () => {
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();

      (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(80, 150));
      vi.advanceTimersByTime(600);
      (visorProps().onPanResponderRelease as () => void)();
      expect(rnTools.alertMock).toHaveBeenCalledTimes(1);
      const [titulo, , botones] = rnTools.alertMock.mock.calls[0];
      expect(titulo).toBe('Retirar estación 1');
      expect(p.onRetirarEstacion).not.toHaveBeenCalled();
      botones!.find((b) => b.text === 'Retirar')!.onPress!();
      // La estación existe en el servidor: se marca retirada, no se descarta.
      expect(p.onRetirarEstacion).toHaveBeenCalledWith(clave(1), true);
      expect(p.mapa!.onUbicar).not.toHaveBeenCalled();
    });

    it('con la visita bloqueada no se puede entrar en Editar plano', () => {
      const { p } = props({ bloqueada: true }, [revisada(1)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.getByTestId('boton-editar').props.disabled).toBe(true);
    });
  });

  describe('Editar: deshacer de varios niveles', () => {
    const OTRO_PLANO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    type Modelo = { estaciones: EstacionMapa[]; seleccionada: string | null };
    let modelo: Modelo;
    let ops: Record<string, ReturnType<typeof vi.fn>>;
    let aplicar: (f: (e: EstacionMapa[]) => EstacionMapa[]) => void;

    /** Borrador con estado real: aplica las llamadas del recorrido para poder comparar el estado antes y después. */
    function renderConEstado(inicial: EstacionMapa[], tablet = false) {
      rnTools.setWindowDimensions(tablet ? 1024 : 360, tablet ? 1366 : 800);
      modelo = { estaciones: inicial, seleccionada: null };
      const { p, acciones } = props({}, []);
      const mapaBase = p.mapa!;
      let refrescar: () => void = () => undefined;
      const cambiar = (f: (e: EstacionMapa[]) => EstacionMapa[]) => {
        modelo.estaciones = f(modelo.estaciones);
        refrescar();
      };
      const sobre = (clave: string, f: (e: EstacionMapa) => EstacionMapa) =>
        cambiar((es) => es.map((e) => (claveEstacion(e) === clave ? f(e) : e)));
      aplicar = cambiar;
      ops = {
        onCrearEstacion: vi.fn((d: { numero: number; tipoDispositivo: 'CEBO_RATICIDA'; planoId: string; posicion: { x: number; y: number }; seleccionar?: boolean }) => {
          cambiar((es) => [...es, { ...crearEstacionDrt(d.numero, { tipoDispositivo: d.tipoDispositivo, estadoFisico: 'BUENAS_CONDICIONES' }), planoId: d.planoId, posicionEnImagen: d.posicion }]);
          if (d.seleccionar !== false) modelo.seleccionada = claveEstacion({ planoId: d.planoId, numero: d.numero });
          refrescar();
        }),
        onUbicar: vi.fn((c: string, _pl: string, pos: { x: number; y: number }) => sobre(c, (e) => ({ ...e, posicionEnImagen: pos }))),
        onRetirarEstacion: vi.fn((c: string, existe: boolean) =>
          cambiar((es) => (existe ? es.map((e) => (claveEstacion(e) === c ? { ...e, retirada: true } : e)) : es.filter((e) => claveEstacion(e) !== c))),
        ),
        cambiarTipoDispositivo: vi.fn((c: string, t: 'CEBO_RATICIDA') => sobre(c, (e) => ({ ...e, tipoDispositivo: t }))),
        cambiarDato: vi.fn((c: string, campo: string, valor: unknown) => sobre(c, (e) => ({ ...e, [campo]: valor }))),
      };
      const Envoltorio = () => {
        const [, setVersion] = React.useState(0);
        refrescar = () => setVersion((n) => n + 1);
        return React.createElement(RecorridoEstaciones, {
          ...p,
          estaciones: modelo.estaciones,
          estacionSeleccionada: modelo.seleccionada,
          mapa: { ...mapaBase, onUbicar: ops.onUbicar, onCrearEstacion: ops.onCrearEstacion } as typeof mapaBase,
          accionesEstacion: { ...acciones, cambiarTipoDispositivo: ops.cambiarTipoDispositivo, cambiarDato: ops.cambiarDato } as unknown as Acciones,
          onRetirarEstacion: ops.onRetirarEstacion,
          onSeleccionarEstacion: (c: string) => {
            modelo.seleccionada = c;
          },
        });
      };
      testRuntime.render(Envoltorio as never, {} as never);
      medirVisor();
      entrarEditar();
      medirVisor();
    }
    /** Lo que importa de cada estación, para comparar con deep equal. */
    const foto = () =>
      modelo.estaciones.map((e) => ({
        clave: claveEstacion(e),
        posicion: e.posicionEnImagen,
        tipo: e.tipoDispositivo ?? null,
        retirada: Boolean(e.retirada),
      }));
    const base = (numero: number, planoId: string, x: number, y: number): EstacionMapa => ({
      ...revisada(numero),
      planoId,
      tipoDispositivo: 'CEBO_RATICIDA',
      posicionEnImagen: { x, y },
    });
    const botonFranja = () => testRuntime.queryByTestId('editar-deshacer');
    const arrastrar = (de: [number, number], a: [number, number]) => {
      (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(...de));
      (visorProps().onPanResponderMove as (e: unknown, s: unknown) => void)(toque(...a), { dx: a[0] - de[0], dy: a[1] - de[1] });
      (visorProps().onPanResponderRelease as () => void)();
    };
    const retirar = (x: number, y: number) => {
      (visorProps().onPanResponderGrant as (e: unknown) => void)(toque(x, y));
      vi.advanceTimersByTime(600);
      (visorProps().onPanResponderRelease as () => void)();
      rnTools.alertMock.mock.calls.at(-1)![2]!.find((b) => b.text === 'Retirar')!.onPress!();
    };

    beforeEach(() => rnTools.alertMock.mockClear());

    it('sin acciones no hay botón fijo; cada acción lo cuenta', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      expect(botonFranja()).toBeNull();
      tocarMapa(40, 120);
      expect(texto('editar-deshacer')).toBe('1');
      tocarMapa(200, 190);
      expect(texto('editar-deshacer')).toBe('2');
    });

    it('crear 3 y deshacer 3 veces: quedan 0 nuevas y el estado es el inicial', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      const inicial = foto();
      tocarMapa(40, 120);
      tocarMapa(200, 190);
      tocarMapa(300, 250);
      expect(modelo.estaciones).toHaveLength(5);
      presionar('editar-deshacer');
      presionar('editar-deshacer');
      presionar('editar-deshacer');
      expect(modelo.estaciones).toHaveLength(2);
      expect(foto()).toEqual(inicial);
      expect(botonFranja()).toBeNull();
    });

    it('mover y deshacer devuelve la estación a su posición anterior', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      arrastrar([80, 150], [200, 190]);
      expect(modelo.estaciones[0].posicionEnImagen).toEqual({ x: 0.5, y: 0.5 });
      presionar('editar-deshacer');
      expect(modelo.estaciones[0].posicionEnImagen).toEqual({ x: 0.2, y: 0.3 });
    });

    it('alternar el tipo nuevo tras colocar una estación conserva el tipo de ambas', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      tocarMapa(40, 120);
      presionar('tipo-nuevo-TRAMPA_GOMA');
      tocarMapa(300, 250);
      expect(modelo.estaciones.find((e) => e.numero === 3)!.tipoDispositivo).toBe('CEBO_RATICIDA');
      expect(modelo.estaciones.find((e) => e.numero === 4)!.tipoDispositivo).toBe('TRAMPA_GOMA');
      expect(texto('editar-deshacer')).toBe('2');
      presionar('editar-deshacer');
      expect(modelo.estaciones.some((e) => e.numero === 4)).toBe(false);
      expect(modelo.estaciones.find((e) => e.numero === 3)!.tipoDispositivo).toBe('CEBO_RATICIDA');
    });

    it('deshacer y rehacer una edición afecta solo al tipo de la estación editada', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)], true);
      presionar('tipo-nuevo-TRAMPA_GOLPE');
      tocarMapa(40, 120);
      presionar('boton-mas-estacion');
      presionar('chip-estacion-dispositivo-3-TRAMPA_GOMA');
      const tipo = () => modelo.estaciones.find((e) => e.numero === 3)!.tipoDispositivo;
      expect(tipo()).toBe('TRAMPA_GOMA');
      presionar('editar-deshacer');
      expect(tipo()).toBe('TRAMPA_GOLPE');
      presionar('editar-rehacer');
      expect(tipo()).toBe('TRAMPA_GOMA');
      expect(testRuntime.getByTestId('tipo-nuevo-TRAMPA_GOLPE').props.accessibilityState).toMatchObject({ selected: true });
    });

    it('secuencia mixta (crear, mover, crear, tipo, retirar) deshecha 5 veces vuelve al estado inicial exacto', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)], true);
      const inicial = foto();
      tocarMapa(40, 120); // crea la 3
      arrastrar([80, 150], [200, 190]); // mueve la 1
      tocarMapa(300, 250); // crea la 4 (queda activa)
      presionar('boton-mas-estacion');
      presionar('chip-estacion-dispositivo-4-TRAMPA_GOMA');
      // Mover la 3 después de crearla: deshacer su creación igual la borra.
      arrastrar([40, 120], [60, 130]);
      retirar(200, 190); // retira la 1 (ya movida a 0.5, 0.5)
      expect(texto('editar-deshacer')).toBe('6');
      expect(foto()).not.toEqual(inicial);
      for (let i = 0; i < 6; i++) presionar('editar-deshacer');
      expect(foto()).toEqual(inicial);
      expect(botonFranja()).toBeNull();
    });

    it('deshacer un retiro restaura la estación del servidor con su posición y tipo', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      const inicial = foto();
      retirar(80, 150);
      expect(modelo.estaciones.find((e) => e.numero === 1)!.retirada).toBe(true);
      presionar('editar-deshacer');
      expect(foto()).toEqual(inicial);
    });

    it('deshacer el retiro de una estación solo del borrador (descartada) la vuelve a crear con su tipo y lugar', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      tocarMapa(40, 120); // la 3
      const antes = foto();
      retirar(40, 120);
      expect(modelo.estaciones.some((e) => e.numero === 3)).toBe(false);
      presionar('editar-deshacer');
      expect(foto()).toEqual(antes);
    });

    it('una entrada huérfana (la estación ya no existe) se descarta sin error y sin tocar nada', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6), base(3, OTRO_PLANO, 0.1, 0.1)]);
      tocarMapa(40, 120); // crea la 3 de PLANO (la 3 de OTRO_PLANO ya existe)
      // Otra vía quita la estación creada.
      aplicar((es) => es.filter((e) => claveEstacion(e) !== clave(3)));
      const sinLaCreada = foto();
      expect(() => presionar('editar-deshacer')).not.toThrow();
      expect(foto()).toEqual(sinLaCreada);
      expect(ops.onRetirarEstacion).not.toHaveBeenCalled();
      expect(botonFranja()).toBeNull();
    });

    it('la misma clave numérica en otro plano no se toca al deshacer', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(1, OTRO_PLANO, 0.7, 0.7)]);
      arrastrar([80, 150], [200, 190]); // mueve la 1 de PLANO
      presionar('editar-deshacer');
      const ajena = modelo.estaciones.find((e) => claveEstacion(e) === clave(1, OTRO_PLANO))!;
      expect(ajena.posicionEnImagen).toEqual({ x: 0.7, y: 0.7 });
      expect(ops.onUbicar).toHaveBeenLastCalledWith(clave(1), PLANO, { x: 0.2, y: 0.3 }, expect.anything());
      // Deshacer una creación tampoco borra la del mismo número en el otro plano.
      tocarMapa(300, 250); // crea la 2 de PLANO
      presionar('editar-deshacer');
      expect(modelo.estaciones.map(claveEstacion).sort()).toEqual([clave(1), clave(1, OTRO_PLANO)].sort());
    });

    it('la pila guarda como máximo 20 acciones', () => {
      renderConEstado([]);
      for (let i = 0; i < 25; i++) tocarMapa(20 + (i % 5) * 80, 100 + Math.floor(i / 5) * 45);
      expect(texto('editar-deshacer')).toBe('20');
    });

    it('"Listo" vacía la pila: al volver a Editar no queda nada por deshacer', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      tocarMapa(40, 120);
      expect(texto('editar-deshacer')).toBe('1');
      presionar('modo-listo');
      expect(botonFranja()).toBeNull();
      entrarEditar();
      expect(botonFranja()).toBeNull();
    });

    it('la franja de Editar contiene el nombre con elipsis y los botones sin desbordar', () => {
      renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
      tocarMapa(40, 120);
      const fila = testRuntime.getByTestId('barra-editando');
      expect(fila.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ overflow: 'hidden' })]));
      const nombre = descendientes(fila).find((n) => n.props.numberOfLines === 1 && n.props.ellipsizeMode === 'tail')!;
      expect(nombre.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ minWidth: 0, flexShrink: 1 })]));
      for (const id of ['modo-listo', 'editar-deshacer']) {
        const estilo = ([] as Record<string, unknown>[]).concat(testRuntime.getByTestId(id).props.style as never).filter(Boolean);
        expect(estilo).toEqual(expect.arrayContaining([expect.objectContaining({ height: 48, flexShrink: 0 })]));
      }
    });

    describe('rehacer', () => {
      const botonRehacer = () => testRuntime.queryByTestId('editar-rehacer');
      const claves = () => modelo.estaciones.map(claveEstacion);

      it('deshacer 6 acciones mixtas da el estado inicial y rehacer 6 veces da el estado final', () => {
        renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)], true);
        const inicial = foto();
        tocarMapa(40, 120); // crea la 3
        arrastrar([80, 150], [200, 190]); // mueve la 1
        tocarMapa(300, 250); // crea la 4
        presionar('boton-mas-estacion');
        presionar('chip-estacion-dispositivo-4-TRAMPA_GOMA');
        arrastrar([40, 120], [60, 130]); // mueve la 3
        retirar(200, 190); // retira la 1
        const final = foto();
        expect(botonRehacer()).toBeNull();
        for (let i = 0; i < 6; i++) presionar('editar-deshacer');
        expect(foto()).toEqual(inicial);
        expect(texto('editar-rehacer')).toBe('6');
        for (let i = 0; i < 6; i++) presionar('editar-rehacer');
        expect(foto()).toEqual(final);
        expect(botonRehacer()).toBeNull();
        expect(texto('editar-deshacer')).toBe('6');
        expect(new Set(claves()).size).toBe(claves().length);
      });

      it('los botones son íconos con contador y etiqueta completa', () => {
        renderConEstado([base(1, PLANO, 0.2, 0.3)]);
        tocarMapa(40, 120);
        presionar('editar-deshacer');
        expect(iconos('editar-rehacer')).toContain('Redo2');
        expect(testRuntime.getByTestId('editar-rehacer').props.accessibilityLabel).toBe('Rehacer el último cambio deshecho, 1 en total');
        const estilo = ([] as Record<string, unknown>[]).concat(testRuntime.getByTestId('editar-rehacer').props.style as never).filter(Boolean);
        expect(estilo).toEqual(expect.arrayContaining([expect.objectContaining({ height: 48, flexShrink: 0 })]));
      });

      it('deshacer 2 y hacer una acción nueva vacía rehacer', () => {
        renderConEstado([base(1, PLANO, 0.2, 0.3)]);
        tocarMapa(40, 120);
        tocarMapa(200, 190);
        presionar('editar-deshacer');
        presionar('editar-deshacer');
        expect(texto('editar-rehacer')).toBe('2');
        tocarMapa(300, 250);
        expect(botonRehacer()).toBeNull();
      });

      it('rehacer una creación con el número ya ocupado se descarta con aviso y no duplica la clave', () => {
        renderConEstado([base(1, PLANO, 0.2, 0.3)]);
        tocarMapa(40, 120); // crea la 3 (la 2 es del servidor)
        presionar('editar-deshacer');
        aplicar((es) => [...es, base(3, PLANO, 0.9, 0.9)]); // otra vía ocupa el 3
        const antes = foto();
        presionar('editar-rehacer');
        expect(ops.onCrearEstacion).toHaveBeenCalledTimes(1);
        expect(foto()).toEqual(antes);
        expect(new Set(claves()).size).toBe(claves().length);
        expect(texto('mapa-aviso')).toContain('No se puede rehacer: el número 3 ya está en uso');
        expect(botonRehacer()).toBeNull();
      });

      it('una entrada huérfana (la estación ya no existe) se descarta sin error ni cambios', () => {
        renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
        arrastrar([80, 150], [200, 190]);
        presionar('editar-deshacer');
        aplicar((es) => es.filter((e) => claveEstacion(e) !== clave(1)));
        const antes = foto();
        ops.onUbicar.mockClear();
        expect(() => presionar('editar-rehacer')).not.toThrow();
        expect(foto()).toEqual(antes);
        expect(ops.onUbicar).not.toHaveBeenCalled();
        expect(botonRehacer()).toBeNull();
      });

      it('la misma clave numérica en otro plano no se toca al rehacer', () => {
        renderConEstado([base(1, PLANO, 0.2, 0.3), base(1, OTRO_PLANO, 0.7, 0.7)]);
        arrastrar([80, 150], [200, 190]);
        presionar('editar-deshacer');
        presionar('editar-rehacer');
        const propia = modelo.estaciones.find((e) => claveEstacion(e) === clave(1))!;
        const ajena = modelo.estaciones.find((e) => claveEstacion(e) === clave(1, OTRO_PLANO))!;
        expect(propia.posicionEnImagen).toEqual({ x: 0.5, y: 0.5 });
        expect(ajena.posicionEnImagen).toEqual({ x: 0.7, y: 0.7 });
        // Si la de este plano desaparece, rehacer no mueve a la del otro plano.
        presionar('editar-deshacer');
        aplicar((es) => es.filter((e) => claveEstacion(e) !== clave(1)));
        presionar('editar-rehacer');
        expect(modelo.estaciones.find((e) => claveEstacion(e) === clave(1, OTRO_PLANO))!.posicionEnImagen).toEqual({ x: 0.7, y: 0.7 });
      });

      it('la pila de rehacer guarda como máximo 20', () => {
        renderConEstado([]);
        for (let i = 0; i < 25; i++) tocarMapa(20 + (i % 5) * 80, 100 + Math.floor(i / 5) * 45);
        for (let i = 0; i < 20; i++) presionar('editar-deshacer');
        expect(texto('editar-rehacer')).toBe('20');
      });

      it('"Listo" vacía ambas pilas y en Editar no existe el Deshacer del aviso', () => {
        renderConEstado([base(1, PLANO, 0.2, 0.3), base(2, PLANO, 0.8, 0.6)]);
        tocarMapa(40, 120);
        tocarMapa(200, 190);
        presionar('editar-deshacer');
        expect(testRuntime.queryByTestId('mapa-aviso')).not.toBeNull();
        expect(testRuntime.queryByTestId('mapa-deshacer')).toBeNull();
        expect(texto('editar-deshacer')).toBe('1');
        expect(texto('editar-rehacer')).toBe('1');
        presionar('modo-listo');
        entrarEditar();
        expect(botonFranja()).toBeNull();
        expect(botonRehacer()).toBeNull();
      });
    });
  });

  describe('Editar: solo un toque real crea una estación', () => {
    const dedos = (...pts: [number, number][]) => ({ nativeEvent: { touches: pts.map(([x, y]) => ({ locationX: x, locationY: y })) } });
    const montar = () => {
      rnTools.setWindowDimensions(360, 800);
      const r = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, r.p);
      medirVisor();
      entrarEditar();
      medirVisor();
      return r.p;
    };
    const grant = (e: unknown) => (visorProps().onPanResponderGrant as (e: unknown) => void)(e);
    const mover = (e: unknown, dx: number, dy: number) => (visorProps().onPanResponderMove as (e: unknown, s: unknown) => void)(e, { dx, dy });
    const soltar = () => (visorProps().onPanResponderRelease as () => void)();

    it('un toque breve y quieto crea la estación (también con un pequeño temblor)', () => {
      const p = montar();
      grant(dedos([40, 120]));
      mover(dedos([43, 121]), 3, 1);
      soltar();
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(1);
    });

    it('un toque largo (250 ms o más) sobre un vacío no crea', () => {
      const p = montar();
      grant(dedos([40, 120]));
      vi.advanceTimersByTime(260);
      soltar();
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
    });

    it('mover el dedo 10 dp o más no crea, aunque vuelva al punto de partida', () => {
      const p = montar();
      grant(dedos([40, 120]));
      mover(dedos([52, 120]), 12, 0);
      mover(dedos([40, 120]), 0, 0);
      soltar();
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
    });

    it('un segundo dedo momentáneo (sin llegar a mover) cancela el toque', () => {
      const p = montar();
      grant(dedos([40, 120]));
      (visorProps().onPanResponderStart as (e: unknown) => void)(dedos([40, 120], [200, 190]));
      soltar();
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
    });

    it('pellizcar y soltar el último dedo no crea', () => {
      const p = montar();
      grant(dedos([100, 150]));
      mover(dedos([100, 150], [200, 150]), 0, 0);
      mover(dedos([80, 150], [220, 150]), 0, 0);
      soltar();
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
      expect(p.mapa!.onUbicar).not.toHaveBeenCalled();
    });

    it('desplazar el plano con un dedo no crea', () => {
      const p = montar();
      grant(dedos([300, 250]));
      mover(dedos([260, 250]), -40, 0);
      soltar();
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
    });

    it('en tablet rige la misma regla', () => {
      rnTools.setWindowDimensions(1024, 1366);
      const { p } = props({}, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      entrarEditar();
      medirVisor();
      grant(dedos([40, 120]));
      (visorProps().onPanResponderStart as (e: unknown) => void)(dedos([40, 120], [200, 190]));
      soltar();
      expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
      vi.advanceTimersByTime(400); // pasó el periodo de gracia del gesto multitáctil
      tocarMapa(40, 120);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(1);
    });

    describe('pellizco soltado dedo por dedo', () => {
      const liberar = (evt?: unknown, estado?: unknown) => (visorProps().onPanResponderRelease as (e?: unknown, s?: unknown) => void)(evt, estado);
      const grantConEstado = (e: unknown, n: number) => (visorProps().onPanResponderGrant as (e: unknown, s: unknown) => void)(e, { numberActiveTouches: n });

      it('secuencia real: grant con 2 toques, release parcial, nuevo grant con 1, release final: no crea', () => {
        const p = montar();
        grantConEstado(dedos([100, 150], [200, 150]), 2);
        liberar(dedos([200, 150]), { numberActiveTouches: 1 }); // sale el primer dedo
        grantConEstado(dedos([200, 150]), 1); // el PanResponder vuelve a conceder con un solo toque
        liberar(dedos(), { numberActiveTouches: 0 }); // sale el último
        expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
        expect(p.mapa!.onUbicar).not.toHaveBeenCalled();
      });

      it('varios grants dentro del mismo ciclo no lo limpian (3 dedos que salen de a uno)', () => {
        const p = montar();
        grantConEstado(dedos([100, 150], [200, 150], [300, 150]), 3);
        liberar(dedos([200, 150], [300, 150]), { numberActiveTouches: 2 });
        grantConEstado(dedos([200, 150], [300, 150]), 2);
        liberar(dedos([300, 150]), { numberActiveTouches: 1 });
        grantConEstado(dedos([300, 150]), 1);
        liberar(dedos(), { numberActiveTouches: 0 });
        expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
      });

      it('pellizcar, soltar los dos y tocar enseguida (menos de 350 ms) no crea', () => {
        const p = montar();
        grant(dedos([100, 150], [200, 150]));
        liberar(dedos());
        vi.advanceTimersByTime(300);
        tocarMapa(40, 120);
        expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
      });

      it('tocar pasados 350 ms sí crea', () => {
        const p = montar();
        grant(dedos([100, 150], [200, 150]));
        liberar(dedos());
        vi.advanceTimersByTime(350);
        tocarMapa(40, 120);
        expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(1);
      });

      const pellizcoDedoPorDedo = (x: number, y: number) => {
        grantConEstado(dedos([x, y], [x + 100, y]), 2);
        liberar(dedos([x + 100, y]), { numberActiveTouches: 1 });
        grantConEstado(dedos([x, y]), 1);
        liberar(dedos(), { numberActiveTouches: 0 });
      };

      it('sobre una estación no la selecciona (Editar), ni dentro de la gracia; después de 350 ms sí', () => {
        const p = montar();
        const onSel = (p.onSeleccionarEstacion as ReturnType<typeof vi.fn>);
        pellizcoDedoPorDedo(80, 150);
        expect(onSel).not.toHaveBeenCalled();
        vi.advanceTimersByTime(300);
        tocarMapa(80, 150);
        expect(onSel).not.toHaveBeenCalled();
        vi.advanceTimersByTime(60);
        tocarMapa(80, 150);
        expect(onSel).toHaveBeenCalledWith(clave(1));
      });

      it('en Inspeccionar (celular) ni selecciona una estación ni deselecciona al soltar sobre un vacío', () => {
        rnTools.setWindowDimensions(360, 800);
        const { p } = props({}, [revisada(1), revisada(2)]);
        testRuntime.render(RecorridoEstaciones, p);
        medirVisor();
        pellizcoDedoPorDedo(80, 150);
        pellizcoDedoPorDedo(200, 190);
        expect(p.onSeleccionarEstacion).not.toHaveBeenCalled();
        expect(p.onDeseleccionarEstacion).not.toHaveBeenCalled();
        vi.advanceTimersByTime(400);
        tocarMapa(80, 150);
        expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(1));
        tocarMapa(200, 190);
        expect(p.onDeseleccionarEstacion).toHaveBeenCalledTimes(1);
      });

      it('en tablet rige lo mismo', () => {
        rnTools.setWindowDimensions(1024, 1366);
        const { p } = props({}, [revisada(1), revisada(2)]);
        testRuntime.render(RecorridoEstaciones, p);
        medirVisor();
        pellizcoDedoPorDedo(80, 150);
        expect(p.onSeleccionarEstacion).not.toHaveBeenCalled();
      });

      it('un toque normal sigue creando y no deja gracia: otro toque seguido también crea', () => {
        const p = montar();
        tocarMapa(40, 120);
        tocarMapa(200, 190);
        expect(p.mapa!.onCrearEstacion).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('panel de la estación', () => {
    it('"Sin actividad" registra la estación (estado físico Bueno por defecto) y avanza a la siguiente pendiente', () => {
      const { p, acciones } = props({}, [pendiente(1), revisada(2), pendiente(3)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('chip-estado-estacion-SIN_ACTIVIDAD');
      expect(acciones.cambiarEstado).toHaveBeenCalledWith(clave(1), 'SIN_ACTIVIDAD');
      expect(acciones.cambiarEstadoFisico).toHaveBeenCalledWith(clave(1), 'BUENAS_CONDICIONES');
      expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(clave(3));
    });

    it('los demás estados registran pero no avanzan (hay datos que completar)', () => {
      const { p, acciones } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('chip-estado-estacion-CON_CONSUMO');
      expect(acciones.cambiarEstado).toHaveBeenCalledWith(clave(1), 'CON_CONSUMO');
      presionar('chip-estado-estacion-SIN_ACCESO');
      presionar('chip-estado-estacion-EXTRAVIADA');
      expect(p.onSeleccionarEstacion).not.toHaveBeenCalled();
    });

    it('si la estación ya tenía estado físico no se lo pisa al registrar', () => {
      const { p, acciones } = props({}, [revisada(1, { estadoFisico: 'MALAS_CONDICIONES' }), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('chip-estado-estacion-SIN_ACTIVIDAD');
      expect(acciones.cambiarEstadoFisico).not.toHaveBeenCalled();
    });

    it('con consumo ofrece 25/50/75/100 % y el stepper de lo repuesto', () => {
      const est = revisada(1, { estado: 'CON_CONSUMO', huboConsumo: true, porcentajeConsumo: 50, consumoGramos: 10, cantidadReposicion: 10, repuestoGramos: 10 });
      const { p, acciones } = props({}, [est]);
      testRuntime.render(RecorridoEstaciones, p);
      for (const pct of [25, 50, 75, 100]) expect(testRuntime.queryByTestId(`chip-porcentaje-estacion-1-${pct}`)).not.toBeNull();
      expect(testRuntime.queryByTestId('chip-porcentaje-estacion-1-0')).toBeNull();
      presionar('chip-porcentaje-estacion-1-75');
      expect(acciones.cambiarPorcentaje).toHaveBeenCalledWith(clave(1), 75);
      expect(acciones.cambiarRepuesto).toHaveBeenLastCalledWith(clave(1), 15);
      acciones.cambiarRepuesto.mockClear();
      expect(texto('repuesto-valor-1')).toBe('10 g');
      presionar('repuesto-mas-1');
      expect(acciones.cambiarRepuesto).toHaveBeenLastCalledWith(clave(1), 15);
      presionar('repuesto-menos-1');
      expect(acciones.cambiarRepuesto).toHaveBeenLastCalledWith(clave(1), 5);
    });

    it('un cebadero en malas condiciones y sin actividad permite reponer el cebo', () => {
      const est = revisada(1, { estado: 'SIN_ACTIVIDAD', estadoFisico: 'MALAS_CONDICIONES' });
      const { p, acciones } = props({}, [est]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('estacion-card-1')).toContain('Cambio de cebo por mal estado (g)');
      expect(texto('repuesto-valor-1')).toBe('0 g');
      expect(texto('boton-reponer-base-1')).toBe('Reponer 20 g');
      presionar('repuesto-mas-1');
      expect(acciones.cambiarRepuesto).toHaveBeenLastCalledWith(clave(1), 5);
      presionar('boton-reponer-base-1');
      expect(acciones.cambiarRepuesto).toHaveBeenLastCalledWith(clave(1), 20);
    });

    it('al elegir un % prellena lo repuesto con lo consumido, salvo que ya se haya ajustado a mano', () => {
      const sin = revisada(1, { estado: 'CON_CONSUMO', huboConsumo: true, porcentajeConsumo: 25, consumoGramos: 5, cantidadReposicion: 0, repuestoGramos: 0 });
      const a = props({}, [sin]);
      testRuntime.render(RecorridoEstaciones, a.p);
      presionar('chip-porcentaje-estacion-1-50');
      expect(a.acciones.cambiarRepuesto).toHaveBeenLastCalledWith(clave(1), 10);
      testRuntime.unmount();

      const manual = revisada(1, { estado: 'CON_CONSUMO', huboConsumo: true, porcentajeConsumo: 25, consumoGramos: 5, cantidadReposicion: 8, repuestoGramos: 8 });
      const b = props({}, [manual]);
      testRuntime.render(RecorridoEstaciones, b.p);
      presionar('chip-porcentaje-estacion-1-50');
      expect(b.acciones.cambiarRepuesto).toHaveBeenLastCalledWith(clave(1), 8);
    });

    it('el estado físico va en una sola fila con su etiqueta', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1)]).p);
      const fila = descendientes(testRuntime.getByTestId('estacion-card-1')).find(
        (n) =>
          descendientes(n).some((d) => d.props.testID === 'chip-estado-fisico-estacion-1-BUENAS_CONDICIONES') &&
          descendientes(n).some((d) => d.props.testID === 'chip-estado-fisico-estacion-1-MALAS_CONDICIONES') &&
          descendientes(n).some((d) => d.type === 'Text' && d.children.join('') === 'Estado físico') &&
          [n.props.style].flat(5).some((x) => x && (x as { flexDirection?: string }).flexDirection === 'row'),
      );
      expect(fila).toBeDefined();
      expect([fila!.props.style].flat(5).some((x) => x && (x as { minHeight?: number }).minHeight === 48)).toBe(true);
    });

    it('los mensajes con campo propio no se repiten arriba; los demás sí', () => {
      const est = revisada(1, { estado: 'SIN_ACCESO' });
      const { p } = props({ mensajesEstacionActiva: ['Debe indicar el motivo en observaciones (SIN_ACCESO).', 'Falta algo sin campo propio.'] }, [est]);
      testRuntime.render(RecorridoEstaciones, p);
      const t = testRuntime.getTextContent(testRuntime.getByTestId('estacion-card-1'));
      expect(t).not.toContain('• Debe indicar el motivo');
      expect(t).toContain('Indique el motivo de falta de acceso.');
      expect(t).toContain('• Falta algo sin campo propio.');
    });

    it('una trampa con captura no pide porcentaje ni repuesto, y sus textos hablan de captura', () => {
      const trampa = revisada(1, { tipoDispositivo: 'TRAMPA_GOMA', estado: 'CON_CONSUMO', huboConsumo: true });
      testRuntime.render(RecorridoEstaciones, props({}, [trampa]).p);
      expect(texto('chip-estado-estacion-CON_CONSUMO')).toContain('Con captura');
      expect(texto('chip-estado-estacion-SIN_ACTIVIDAD')).toContain('Sin captura');
      expect(testRuntime.queryByTestId('repuesto-valor-1')).toBeNull();
      expect(testRuntime.queryByTestId('chip-porcentaje-estacion-1-25')).toBeNull();
    });

    it('muestra "Estación N · tipo", estado físico sin marcar hasta que se registra y "Más" plegado', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.getTextContent(testRuntime.getByTestId('estacion-card-1'))).toContain('Estación 1 · Cebo raticida');
      expect(testRuntime.getByTestId('chip-estado-fisico-estacion-1-BUENAS_CONDICIONES').props.accessibilityState).toMatchObject({ selected: false });
      expect(testRuntime.queryByTestId('mas-estacion-1')).toBeNull();
      presionar('boton-mas-estacion');
      expect(testRuntime.queryByTestId('mas-estacion-1')).not.toBeNull();
      expect(testRuntime.queryByTestId('input-observacion-estacion-1')).not.toBeNull();
      expect(testRuntime.queryByTestId('toggle-estacion-retirada-1')).toBeNull();
      expect(testRuntime.queryByTestId(`chip-estacion-plano-1-${PLANO}`)).toBeNull();
      expect(testRuntime.getTextContent(testRuntime.getByTestId('boton-mas-estacion'))).toBe('Ocultar detalles');
      expect(testRuntime.getTextContent(testRuntime.getByTestId('boton-mas-estacion'))).not.toContain('retirar');
    });

    it('confirma brevemente el cebo aplicado con los detalles plegados', () => {
      const onUsarVisita = vi.fn();
      const ceboVisita = {
        resumen: 'Pellets · 30 g · Lote L-B · vence ene. 2027',
        propias: [clave(2)],
        coincide: () => false,
        onMarcarPropio: vi.fn(),
        onUsarVisita,
      };
      const { p } = props({ estacionSeleccionada: clave(2), ceboVisita }, [revisada(2)]);
      let actualizarProps!: (next: typeof p) => void;
      function Host() {
        const [actual, setActual] = testRuntime.reactMock.useState(p);
        actualizarProps = setActual;
        return testRuntime.reactMock.createElement(RecorridoEstaciones, actual as unknown as Record<string, unknown>);
      }
      testRuntime.render(Host);
      expect(testRuntime.queryByTestId('mas-estacion-2')).toBeNull();
      expect(texto('boton-usar-cebo-visita-2')).toBe('Usar cebo de la visita');
      expect(testRuntime.getByTestId('boton-usar-cebo-visita-2').props.style)
        .toContainEqual(expect.objectContaining({ minHeight: 48 }));
      expect(texto('estacion-card-2')).toContain(ceboVisita.resumen);
      presionar('boton-usar-cebo-visita-2');
      expect(onUsarVisita).toHaveBeenCalledTimes(1);
      expect(onUsarVisita).toHaveBeenCalledWith(clave(2));
      actualizarProps({ ...p, ceboVisita: { ...ceboVisita, propias: [], coincide: () => true } });
      expect(testRuntime.queryByTestId('boton-usar-cebo-visita-2')).toBeNull();
      expect(texto('estacion-card-2')).toContain('Cebo de la visita aplicado');
      expect(rnTools.alertMock).not.toHaveBeenCalled();
      vi.advanceTimersByTime(3000);
      expect(texto('estacion-card-2')).not.toContain('Cebo de la visita aplicado');
    });

    it('dice qué dato del cebo de la visita falta y lleva a completarlo; no lo repite donde no aplica', () => {
      const onCompletar = vi.fn();
      const ceboVisita = {
        resumen: '20 g · Lote X', propias: [], coincide: () => true, onMarcarPropio: vi.fn(), onUsarVisita: vi.fn(),
        falta: 'la formulación', onCompletar,
      };
      const { p } = props({ ceboVisita, faltantesPorEstacion: new Map([[clave(1), 1]]) }, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('completar-cebo-visita-1')).toContain('Falta la formulación del cebo de la visita');
      presionar('completar-cebo-visita-1');
      expect(onCompletar).toHaveBeenCalledTimes(1);
      testRuntime.render(RecorridoEstaciones, { ...p, faltantesPorEstacion: new Map() });
      expect(testRuntime.queryByTestId('completar-cebo-visita-1')).toBeNull();
    });

    it('descarta la confirmación del cebo al cambiar de estación', () => {
      const ceboVisita = {
        resumen: 'Pellets · 30 g',
        propias: [clave(1)],
        coincide: () => true,
        onMarcarPropio: vi.fn(),
        onUsarVisita: vi.fn(),
      };
      const { p } = props({ ceboVisita }, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('boton-usar-cebo-visita-1');
      expect(texto('estacion-card-1')).toContain('Cebo de la visita aplicado');

      testRuntime.render(RecorridoEstaciones, { ...p, estacionSeleccionada: clave(2) });
      expect(texto('estacion-card-2')).not.toContain('Cebo de la visita aplicado');
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('estacion-card-1')).not.toContain('Cebo de la visita aplicado');
    });

    it('omite la acción de copiar cebo en una trampa o visita bloqueada', () => {
      const ceboVisita = {
        resumen: 'Pellets · 30 g · Lote L-B',
        propias: [],
        coincide: () => false,
        onMarcarPropio: vi.fn(),
        onUsarVisita: vi.fn(),
      };
      testRuntime.render(RecorridoEstaciones, props({ ceboVisita }, [revisada(1, { tipoDispositivo: 'TRAMPA_GOMA' })]).p);
      expect(testRuntime.queryByTestId('boton-usar-cebo-visita-1')).toBeNull();
      testRuntime.render(RecorridoEstaciones, props({ bloqueada: true, ceboVisita }, [revisada(1)]).p);
      expect(testRuntime.queryByTestId('boton-usar-cebo-visita-1')).toBeNull();
    });

    it('una estación retirada muestra el aviso y "Deshacer retiro" la reactiva; sin retiro no hay botón', () => {
      const { p, acciones } = props({}, [pendiente(1, { retirada: true })]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.queryByTestId('aviso-retirada-1')).not.toBeNull();
      presionar('deshacer-retiro-1');
      expect(acciones.cambiarDato).toHaveBeenCalledWith(clave(1), 'retirada', false);
      testRuntime.unmount();
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('deshacer-retiro-1')).toBeNull();
    });

    it('sin acceso o extraviada piden el motivo a la vista, sin abrir "Más"', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1, { estado: 'SIN_ACCESO' })]).p);
      expect(testRuntime.queryByTestId('input-observacion-estacion-1')).not.toBeNull();
      expect(testRuntime.queryByTestId('mas-estacion-1')).toBeNull();
    });

    it('en malas condiciones ofrece la causa del catálogo y la registra (§5.1)', () => {
      const { p, acciones } = props({}, [revisada(1, { estadoFisico: 'MALAS_CONDICIONES' })]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.queryByTestId('chip-causa-estacion-1-Agua')).not.toBeNull();
      presionar('chip-causa-estacion-1-Polvo');
      expect(acciones.cambiarDato).toHaveBeenCalledWith(clave(1), 'causaEstadoFisico', 'Polvo');
    });

    it('en buenas condiciones no pide causa', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1)]).p);
      expect(testRuntime.queryByTestId('chip-causa-estacion-1-Agua')).toBeNull();
    });

    it('en una instalación la estación nueva solo pide el estado físico; la que ya estaba se inspecciona', () => {
      testRuntime.render(RecorridoEstaciones, props({ primeraVisita: true, actividad: 'INSTALACION' }, [revisada(1, { esInstalacion: true })]).p);
      expect(testRuntime.queryByTestId('chip-estado-estacion-SIN_ACTIVIDAD')).toBeNull();
      expect(testRuntime.queryByTestId('chip-estado-fisico-estacion-1-BUENAS_CONDICIONES')).not.toBeNull();
      testRuntime.unmount();
      testRuntime.render(RecorridoEstaciones, props({ primeraVisita: true, actividad: 'INSTALACION' }, [revisada(1)]).p);
      expect(testRuntime.queryByTestId('chip-estado-estacion-SIN_ACTIVIDAD')).not.toBeNull();
    });

    it.each(['SIN_ACCESO', 'EXTRAVIADA'] as const)('%s no anota ni muestra estado físico', (estado) => {
      const { p, acciones } = props({}, [pendiente(1)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar(`chip-estado-estacion-${estado}`);
      expect(acciones.cambiarEstado).toHaveBeenCalledWith(clave(1), estado);
      expect(acciones.cambiarEstadoFisico).not.toHaveBeenCalled();
      testRuntime.unmount();
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1, { estado })]).p);
      expect(testRuntime.queryByTestId('chip-estado-fisico-estacion-1-BUENAS_CONDICIONES')).toBeNull();
    });

    it('en una Evaluación el consumo no propone reposición', () => {
      const est = revisada(1, { estado: 'CON_CONSUMO', huboConsumo: true, porcentajeConsumo: 25 });
      const { p, acciones } = props({ actividad: 'EVALUACION' }, [est]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('chip-porcentaje-estacion-1-75');
      expect(acciones.cambiarPorcentaje).toHaveBeenCalledWith(clave(1), 75);
      expect(acciones.cambiarRepuesto).not.toHaveBeenCalled();
    });

    it('«No revisar las demás» solo en Emergencia e Instalación, y pide confirmación con el motivo', () => {
      for (const actividad of ['MONITOREO', 'EVALUACION'] as const) {
        testRuntime.render(RecorridoEstaciones, props({ actividad }, [revisada(1), pendiente(2)]).p);
        expect(testRuntime.queryByTestId('boton-no-inspeccionar-demas')).toBeNull();
        testRuntime.unmount();
      }
      const onMarcarNoInspeccionadas = vi.fn();
      testRuntime.render(RecorridoEstaciones, props({ actividad: 'EMERGENCIA', onMarcarNoInspeccionadas }, [revisada(1), pendiente(2)]).p);
      presionar('boton-no-inspeccionar-demas');
      expect(onMarcarNoInspeccionadas).not.toHaveBeenCalled();
      const llamada = vi.mocked(rnTools.rnMock.Alert.alert).mock.calls.at(-1)!;
      expect(llamada[0]).toBe('Dejar 1 estación sin inspección');
      (llamada[2] as { onPress?: () => void }[])[1].onPress?.();
      expect(onMarcarNoInspeccionadas).toHaveBeenCalledWith('No inspeccionada: visita de emergencia');
    });

    it('Instalación en un plano sin estaciones abre en Editar; con estaciones o en Monitoreo, no', () => {
      testRuntime.render(RecorridoEstaciones, props({ actividad: 'INSTALACION', primeraVisita: true }, [], { datos: datosDe([]) }).p);
      expect(testRuntime.queryByTestId('modo-listo')).not.toBeNull();
      testRuntime.unmount();
      testRuntime.render(RecorridoEstaciones, props({ actividad: 'MONITOREO' }, [], { datos: datosDe([]) }).p);
      expect(testRuntime.queryByTestId('modo-listo')).toBeNull();
    });
  });

  describe('Siguiente pendiente y contador', () => {
    const lista = () => [pendiente(1), revisada(2), pendiente(3), pendiente(4, { estado: 'SIN_ACCESO' })];

    it('el botón salta a la próxima estación sin revisar por número y da la vuelta', () => {
      const { p } = props({ estacionSeleccionada: clave(1) }, lista());
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('boton-siguiente-pendiente')).toBe('Faltan 1 · Siguiente');
      presionar('boton-siguiente-pendiente');
      expect(p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(3));
      testRuntime.unmount();

      const otra = props({ estacionSeleccionada: clave(3) }, lista());
      testRuntime.render(RecorridoEstaciones, otra.p);
      presionar('boton-siguiente-pendiente');
      expect(otra.p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(1));
    });

    it('sin pendientes y sin paso siguiente el pie no se muestra', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), revisada(2)]).p);
      expect(testRuntime.queryByTestId('boton-siguiente-pendiente')).toBeNull();
    });

    it('en la última pendiente el pie no se muestra', () => {
      testRuntime.render(RecorridoEstaciones, props({ estacionSeleccionada: clave(1) }, [pendiente(1), revisada(2)]).p);
      expect(testRuntime.queryByTestId('boton-siguiente-pendiente')).toBeNull();
    });

    it('el botón del pie mide al menos 48 dp y permite continuar a Resultados', () => {
      testRuntime.render(RecorridoEstaciones, props({ estacionSeleccionada: clave(1) }, [pendiente(1), pendiente(2)]).p);
      expect(testRuntime.getByTestId('boton-siguiente-pendiente').props.style)
        .toContainEqual(expect.objectContaining({ minHeight: 48 }));
      testRuntime.unmount();
      const continuar = props({ onContinuar: vi.fn() }, [revisada(1), revisada(2)]);
      testRuntime.render(RecorridoEstaciones, continuar.p);
      expect(texto('boton-siguiente-pendiente')).toBe('Continuar a Insumos');
    });

    it('el contador cuenta como revisadas las registradas y las marcadas sin acceso o extraviadas', () => {
      testRuntime.render(RecorridoEstaciones, props({}, lista()).p);
      expect(texto('recorrido-avance')).toBe('2/4');
    });

    it('con varios planos muestra el avance de cada plano en el menú', () => {
      const { p } = props({}, [revisada(1, { planoId: PLANO }), pendiente(2, { planoId: PLANO } as Partial<EstacionMapa>)]);
      const otro: PlanoMapa = { ...planoServidor, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', nombre: 'Patio' };
      testRuntime.render(RecorridoEstaciones, { ...p, mapa: { ...p.mapa!, planos: [planoServidor, otro] } });
      presionar('recorrido-plano-activo');
      expect(texto(`mapa-plano-${PLANO}`)).toContain('1/2');
    });
  });

  describe('estaciones del plano en monitoreo', () => {
    it('se vinculan solas al abrir el recorrido, sin botón "Traer las estaciones"', () => {
      const { p } = props({}, []);
      testRuntime.render(RecorridoEstaciones, p);
      expect(p.mapa!.onVincular).toHaveBeenCalledTimes(1);
      expect(p.mapa!.onVincular).toHaveBeenCalledWith(PLANO, [
        expect.objectContaining({ numero: 1, estacionId: E1 }),
        expect.objectContaining({ numero: 2, estacionId: E2 }),
      ]);
      expect(testRuntime.queryByTestId('mapa-traer-estaciones')).toBeNull();
      // Otro render del mismo recorrido no vuelve a pedirlo.
      entrarEditar();
      presionar('modo-listo');
      expect(p.mapa!.onVincular).toHaveBeenCalledTimes(1);
    });

    it('es idempotente: con las estaciones ya en el borrador no vincula nada', () => {
      const { p } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(p.mapa!.onVincular).not.toHaveBeenCalled();
    });

    it('solo vincula las que faltan', () => {
      const { p } = props({}, [pendiente(1)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(p.mapa!.onVincular).toHaveBeenCalledWith(PLANO, [expect.objectContaining({ numero: 2 })]);
    });

    it('en una instalación (ampliación) también trae las que ya estaban; con la visita bloqueada, no', () => {
      const a = props({ primeraVisita: true }, []);
      testRuntime.render(RecorridoEstaciones, a.p);
      expect(a.p.mapa!.onVincular).toHaveBeenCalledWith(PLANO, [expect.objectContaining({ numero: 1 }), expect.objectContaining({ numero: 2 })]);
      testRuntime.unmount();
      const b = props({ bloqueada: true }, []);
      testRuntime.render(RecorridoEstaciones, b.p);
      expect(b.p.mapa!.onVincular).not.toHaveBeenCalled();
    });

    it('espera a tener los datos del plano', () => {
      const { p } = props({}, [], { datos: {} });
      testRuntime.render(RecorridoEstaciones, p);
      expect(p.mapa!.onVincular).not.toHaveBeenCalled();
    });
  });

  describe('historial de la estación', () => {
    it('muestra las 3 últimas inspecciones con fecha, color y resultado', () => {
      const historial = [
        insp('2026-09-01'),
        insp('2026-10-12'),
        insp('2026-11-15', { huboConsumo: true, porcentajeConsumo: 50 }),
        insp('2026-12-03', { estadoEstacion: 'SIN_ACCESO' }),
      ];
      const { p } = props({}, [revisada(1), revisada(2)], { datos: datosDe(construirEstacionesServidor(mapaVisita(historial), imagen)) });
      testRuntime.render(RecorridoEstaciones, p);
      const t = texto('historial-estacion-1');
      expect(t).toContain('12/10');
      expect(t).toContain('sin consumo');
      expect(t).toContain('15/11');
      expect(t).toContain('50%');
      expect(t).toContain('03/12');
      expect(t).toContain('sin acceso');
      expect(t).not.toContain('01/09');
      const puntos = descendientes(testRuntime.getByTestId('historial-estacion-1'))
        .filter((n) => n.type === 'Text' && n.children.join('') === '●')
        .map((n) => (n.props.style as { color: string }).color);
      expect(puntos).toEqual([
        LEYENDA_ESTADO_VISITA.SIN_INSPECCION.color, // la más reciente va primero: es la que nunca se corta
        LEYENDA_ESTADO_VISITA.CON_ACTIVIDAD.color,
        LEYENDA_ESTADO_VISITA.SIN_ACTIVIDAD.color,
      ]);
    });

    it('sin datos del servidor no muestra nada', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), revisada(2)]).p);
      expect(testRuntime.queryByTestId('historial-estacion-1')).toBeNull();
      expect(testRuntime.queryByTestId('ultima-reposicion-1')).toBeNull();
    });

    it('muestra la fecha de la última reposición de cebo (requisito 11)', () => {
      const historial = [
        insp('2026-09-01', { huboConsumo: true, porcentajeConsumo: 50, cantidadReposicion: 10 }),
        insp('2026-10-12'),
      ];
      const { p } = props({}, [revisada(1), revisada(2)], { datos: datosDe(construirEstacionesServidor(mapaVisita(historial), imagen)) });
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('ultima-reposicion-1')).toContain('Última reposición: 01/09/2026');
    });
  });

  describe('leyenda', () => {
    it('el botón abre la hoja con la leyenda de GAFER y se puede cerrar', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1)]).p);
      expect(testRuntime.queryByTestId('leyenda-mapa')).toBeNull();
      presionar('boton-leyenda');
      const t = texto('leyenda-mapa');
      for (const e of Object.values(LEYENDA_ESTADO_VISITA)) expect(t).toContain(e.texto);
      for (const e of Object.values(LEYENDA_TIPO_DISPOSITIVO)) expect(t).toContain(e.texto);
      expect(t).toContain('Aura');
      expect(t).toContain('Aún no revisada en esta visita');
      presionar('leyenda-cerrar');
      expect(testRuntime.queryByTestId('leyenda-mapa')).toBeNull();
    });
  });

  describe('vista Lista y sin plano', () => {
    const sinPlanos = (extra: Partial<RecorridoEstacionesProps> = {}, estaciones: EstacionMapa[] = []) => {
      const r = props(extra, estaciones);
      // Sin planos las estaciones no tienen plano.
      const sinPlano = estaciones.map(({ planoId: _p, ...resto }) => resto as EstacionMapa);
      const elegida = 'estacionSeleccionada' in extra ? extra.estacionSeleccionada : sinPlano[0] ? claveEstacion(sinPlano[0]) : null;
      return { ...r, p: { ...r.p, estaciones: sinPlano, estacionSeleccionada: elegida ?? null, mapa: { ...r.p.mapa!, planos: [], datos: {} } } };
    };

    it('sin planos arranca en Lista con chips por número (gris = sin revisar) y sin botón de foto', () => {
      const { p } = sinPlanos({}, [pendiente(1), revisada(2), pendiente(3, { estado: 'EXTRAVIADA' })]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.queryByTestId('mapa-visor')).toBeNull();
      expect(testRuntime.queryByTestId('lista-recorrido')).not.toBeNull();
      expect(testRuntime.getByTestId('tile-estacion-1').props.accessibilityLabel).toBe('Estación 1, sin revisar');
      expect(testRuntime.getByTestId('tile-estacion-2').props.accessibilityLabel).toBe('Estación 2, sin actividad');
      expect(testRuntime.getByTestId('tile-estacion-3').props.accessibilityLabel).toBe('Estación 3, extraviada');
      expect(testRuntime.queryByTestId('boton-vista')).toBeNull();
      expect(testRuntime.queryByTestId('boton-tomar-foto-plano')).toBeNull();
      // El mismo panel de estación acompaña a la lista.
      expect(testRuntime.queryByTestId('estacion-card-1')).not.toBeNull();
      presionar('tile-estacion-2');
      expect(p.onSeleccionarEstacion).toHaveBeenCalledWith(claveEstacion({ numero: 2 }));
    });

    it('sin planos oculta el botón "+ N" y pide agregar el plano del local antes de crear estaciones', () => {
      const { p } = sinPlanos({}, []);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.queryByTestId('boton-agregar-estacion')).toBeNull();
      expect(p.onAgregarEstacion).not.toHaveBeenCalled();
      expect(testRuntime.queryByTestId('panel-estacion-vacio')).not.toBeNull();
      expect(testRuntime.getTextContent()).toContain(
        'Aún no hay un plano cargado para esta sede. Agregue el plano del local para ubicar las estaciones.',
      );
    });

    it('sin planos pero con estaciones previas sigue permitiendo verlas sin ofrecer agregar más', () => {
      const { p } = sinPlanos({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      expect(testRuntime.queryByTestId('boton-agregar-estacion')).toBeNull();
      expect(testRuntime.queryByTestId('tile-estacion-1')).not.toBeNull();
      expect(testRuntime.queryByTestId('tile-estacion-2')).not.toBeNull();
    });

    it('celular, Lista con estación elegida: la cuadrícula toma 30 % y el panel 70 %', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = sinPlanos({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      const flex = (id: string) => (testRuntime.getByTestId(id).props.style as { flex: number }).flex;
      expect(flex('recorrido-zona-mapa')).toBe(30);
      expect(flex('recorrido-zona-panel')).toBe(70);
      expect(testRuntime.queryByTestId('boton-ampliar-ficha')).toBeNull();
    });

    describe('con varios planos', () => {
      const OTRO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const otro: PlanoMapa = { ...planoServidor, id: OTRO, nombre: 'Patio' };
      const dosPlanos = (estaciones: EstacionMapa[], extra: Partial<RecorridoEstacionesProps> = {}) => {
        const r = props({ estacionSeleccionada: null, ...extra }, estaciones);
        return { ...r, p: { ...r.p, mapa: { ...r.p.mapa!, planos: [planoServidor, otro] } } };
      };
      const estaciones = () => [
        revisada(1, { planoId: PLANO } as Partial<EstacionMapa>),
        revisada(2, { planoId: OTRO } as Partial<EstacionMapa>),
        { ...pendiente(3), planoId: undefined },
        pendiente(4, { planoId: 'no-existe' } as Partial<EstacionMapa>),
      ];

      it('la Lista muestra solo las del plano activo y aparte "Sin plano asignado (N)"', () => {
        const { p } = dosPlanos(estaciones());
        testRuntime.render(RecorridoEstaciones, p);
        presionar('boton-vista');
        expect(testRuntime.queryByTestId('tile-estacion-1')).not.toBeNull();
        expect(testRuntime.queryByTestId('tile-estacion-2')).toBeNull();
        expect(texto('seccion-sin-plano')).toContain('Sin plano asignado (2)');
        expect(texto('seccion-sin-plano')).toContain('Elija una y use Editar plano para ubicarla');
        expect(testRuntime.queryByTestId('tile-estacion-3')).not.toBeNull();
        expect(testRuntime.queryByTestId('tile-estacion-4')).not.toBeNull();
        expect(texto('recorrido-avance')).toBe('2/4');
        expect(texto('recorrido-plano-activo')).toContain('1/1');
      });

      it('cambiar de planta en la Lista no sale de la Lista', () => {
        const { p } = dosPlanos(estaciones());
        testRuntime.render(RecorridoEstaciones, p);
        presionar('boton-vista');
        presionar('recorrido-plano-activo');
        presionar(`mapa-plano-${OTRO}`);
        expect(testRuntime.queryByTestId('lista-recorrido')).not.toBeNull();
        expect(testRuntime.queryByTestId('mapa-visor')).toBeNull();
        expect(testRuntime.queryByTestId('tile-estacion-2')).not.toBeNull();
        expect(testRuntime.queryByTestId('tile-estacion-1')).toBeNull();
      });

      it('"+ N" con plano pasa a Plano en Editar sin crear la estación', () => {
        const { p } = dosPlanos([revisada(1, { planoId: PLANO } as Partial<EstacionMapa>)]);
        testRuntime.render(RecorridoEstaciones, p);
        presionar('boton-vista');
        expect(testRuntime.getByTestId('boton-agregar-estacion').props.accessibilityLabel).toBe('Agregar la estación 3 en el plano');
        presionar('boton-agregar-estacion');
        expect(testRuntime.queryByTestId('mapa-visor')).not.toBeNull();
        expect(testRuntime.queryByTestId('barra-editando')).not.toBeNull();
        expect(p.onAgregarEstacion).not.toHaveBeenCalled();
        expect(p.mapa!.onCrearEstacion).not.toHaveBeenCalled();
      });
    });

    it('el técnico puede elegir Lista aunque haya planos, y volver al Plano', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), revisada(2)]).p);
      expect(testRuntime.queryByTestId('mapa-visor')).not.toBeNull();
      presionar('boton-vista');
      expect(testRuntime.queryByTestId('mapa-visor')).toBeNull();
      expect(testRuntime.getByTestId('boton-editar').props.disabled).toBe(true);
      presionar('boton-vista');
      expect(testRuntime.queryByTestId('mapa-visor')).not.toBeNull();
    });

    it('la Lista señala la atención prioritaria por el aura crítica del servidor', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1), revisada(2)]).p);
      presionar('boton-vista');
      const baldosa = testRuntime.getByTestId('tile-estacion-1');
      expect(descendientes(baldosa)).toContain(testRuntime.getByTestId('aura-critica-1'));
      expect(baldosa.props.accessibilityLabel).toBe('Estación 1, sin revisar, atención prioritaria');
      expect(testRuntime.queryByTestId('aura-critica-2')).toBeNull();
    });
  });

  describe('plano, rendimiento y accesibilidad', () => {
    it('las estaciones sin revisar se dibujan atenuadas con aro gris y la elegida lleva anillo de resalte', () => {
      const { p } = props({ estacionSeleccionada: clave(1) }, [revisada(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      medirVisor();
      const ops = operacionesPicture();
      const atenuadas = ops.filter((o) => o.color?.startsWith('rgba('));
      expect(atenuadas.length).toBeGreaterThan(0);
      expect(ops.some((o) => o.tipo === 'circulo' && o.estilo === 1 && o.color === '#6b7280')).toBe(true); // aro gris de la pendiente
      expect(ops.some((o) => o.tipo === 'circulo' && o.estilo === 1 && o.color === '#ffd400')).toBe(true); // aro de resalte de la elegida (no disco lleno)
      expect(ops.some((o) => o.tipo === 'circulo' && o.estilo === 0 && o.color === '#ffd400')).toBe(false);
      expect(ops.some((o) => o.tipo === 'circulo' && o.estilo === 1 && o.color === '#0f1110')).toBe(true);
    });

    it('un cambio solo del panel no vuelve a dibujar el plano (mismo dibujo)', () => {
      testRuntime.render(RecorridoEstaciones, props({}, [revisada(1), revisada(2)]).p);
      medirVisor();
      const antes = testRuntime.findAll((n) => n.type === 'SkiaPicture')[0].props.picture;
      expect(antes).toBeDefined();
      presionar('boton-mas-estacion');
      presionar('boton-leyenda');
      entrarEditar();
      const despues = testRuntime.findAll((n) => n.type === 'SkiaPicture')[0].props.picture;
      expect(despues).toBe(antes);
    });

    it('con 100 estaciones dibuja una marca por estación', () => {
      const cien = Array.from({ length: 100 }, (_, i): EstacionMapa => ({
        ...revisada(i + 1),
        planoId: PLANO,
        posicionEnImagen: { x: ((i % 10) + 0.5) / 10, y: (Math.floor(i / 10) + 0.5) / 10 },
      }));
      testRuntime.render(RecorridoEstaciones, props({}, cien, { datos: datosDe([]) }).p);
      medirVisor();
      expect(operacionesPicture().filter((o) => o.tipo === 'texto')).toHaveLength(100);
    });

    it('todo lo tocable lleva etiqueta de accesibilidad en español', () => {
      const { p } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('boton-mas-estacion');
      const sinEtiqueta = testRuntime
        .findAll((n) => (n.type === 'Pressable' || n.type === 'TouchableOpacity') && typeof n.props.onPress === 'function')
        .filter((n) => typeof n.props.accessibilityLabel !== 'string' || n.props.accessibilityLabel.length === 0)
        .map((n) => n.props.testID);
      expect(sinEtiqueta).toEqual([]);
    });
  });

  describe('numeración por plano: el mismo número en dos planos son dos estaciones', () => {
    const OTRO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const planoOtro: PlanoMapa = { ...planoServidor, id: OTRO, nombre: 'Planta', servidor: { ...planoServidor.servidor!, id: OTRO, nombre: 'Planta' } };
    const enOtro = (n: number, extra: Partial<EstacionMapa> = {}): EstacionMapa => ({ ...revisada(n, extra), planoId: OTRO });
    const servidorOtro = servidorBase.map((s, i) => ({ ...s, estacionId: `f000000${i + 1}-0000-4000-8000-000000000000` }));
    /** Planta y Almacén tienen cada una su estación 2. */
    const dosPlantas = (estaciones: EstacionMapa[], extra: Partial<RecorridoEstacionesProps> = {}, servidor = servidorOtro) => {
      const r = props(extra, estaciones);
      const datos = { ...datosDe(), [OTRO]: { imagenUri: 'file:///planos/b.jpg', estaciones: servidor, desactualizado: false } };
      return { ...r, p: { ...r.p, mapa: { ...r.p.mapa!, planos: [planoServidor, planoOtro], datos } } };
    };
    const irAPlanta = () => {
      presionar('recorrido-plano-activo');
      presionar(`mapa-plano-${OTRO}`);
    };

    it('tocar la 2 de Planta selecciona la de Planta, no la 2 de Almacén', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = dosPlantas([revisada(1), revisada(2), enOtro(1), enOtro(2)], { estacionSeleccionada: null });
      testRuntime.render(RecorridoEstaciones, p);
      presionar('boton-vista'); // Lista
      irAPlanta();
      presionar('tile-estacion-2');
      expect(p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(2, OTRO));
      expect(p.onSeleccionarEstacion).not.toHaveBeenCalledWith(clave(2, PLANO));
    });

    it('con la 2 de Planta elegida el panel es el de esa estación y "Sin actividad" la registra solo a ella', () => {
      rnTools.setWindowDimensions(1024, 1366);
      const { p, acciones } = dosPlantas([pendienteEn(1, PLANO), pendienteEn(2, PLANO), pendienteEn(2, OTRO)], { estacionSeleccionada: clave(2, OTRO) });
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('recorrido-plano-activo')).toContain('Planta');
      presionar('chip-estado-estacion-SIN_ACTIVIDAD');
      expect(acciones.cambiarEstado).toHaveBeenCalledTimes(1);
      expect(acciones.cambiarEstado).toHaveBeenCalledWith(clave(2, OTRO), 'SIN_ACTIVIDAD');
      expect(acciones.cambiarEstadoFisico).toHaveBeenCalledWith(clave(2, OTRO), 'BUENAS_CONDICIONES');
      expect(acciones.cambiarEstado).not.toHaveBeenCalledWith(clave(2, PLANO), expect.anything());
    });

    it('el número libre y el "+ N" se cuentan dentro del plano activo', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = dosPlantas([revisada(1), revisada(2), revisada(3), enOtro(1)], { estacionSeleccionada: null }, []);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('boton-vista'); // Lista, plano Almacén: 1, 2 y 3 ocupados
      expect(testRuntime.getByTestId('boton-agregar-estacion').props.accessibilityLabel).toContain('estación 4');
      irAPlanta(); // Planta solo tiene la 1
      expect(testRuntime.getByTestId('boton-agregar-estacion').props.accessibilityLabel).toContain('estación 2');
      presionar('boton-agregar-estacion'); // lleva al plano en Editar
      expect(texto('mapa-ayuda-editar')).toBe('Toque el plano donde va la estación 2');
    });

    it('crear sobre el plano nace con el número libre de ese plano', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = dosPlantas([revisada(1), revisada(2), revisada(3), enOtro(1)], { estacionSeleccionada: null }, []);
      testRuntime.render(RecorridoEstaciones, p);
      irAPlanta();
      medirVisor();
      entrarEditar();
      medirVisor();
      tocarMapa(40, 120);
      expect(p.mapa!.onCrearEstacion).toHaveBeenCalledWith(expect.objectContaining({ numero: 2, planoId: OTRO }));
    });

    it('"Siguiente pendiente" recorre el plano activo y, al terminarlo, salta al siguiente plano avisándolo', () => {
      rnTools.setWindowDimensions(411, 914);
      const estaciones = [revisada(1), pendienteEn(2, PLANO), pendienteEn(3, PLANO), pendienteEn(2, OTRO)];
      // Dentro del plano: de la 2 de Almacén pasa a la 3 de Almacén (no a la 2 de Planta).
      const a = dosPlantas(estaciones, { estacionSeleccionada: clave(2, PLANO) });
      testRuntime.render(RecorridoEstaciones, a.p);
      expect(texto('boton-siguiente-pendiente')).toBe('Faltan 1 · Siguiente');
      presionar('boton-siguiente-pendiente');
      expect(a.p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(3, PLANO));
      testRuntime.unmount();
      // Al final del plano: salta a Planta y lo avisa.
      const b = dosPlantas(estaciones, { estacionSeleccionada: clave(3, PLANO) });
      testRuntime.render(RecorridoEstaciones, b.p);
      presionar('boton-siguiente-pendiente');
      expect(b.p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(2, OTRO));
      expect(texto('mapa-aviso')).toContain('Planta');
      expect(texto('recorrido-plano-activo')).toContain('Planta');
    });

    it('con el plano al día pero pendientes en otro, el botón lo dice y salta a él', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = dosPlantas([revisada(1), revisada(2), pendienteEn(2, OTRO)], { estacionSeleccionada: clave(2, PLANO) });
      testRuntime.render(RecorridoEstaciones, p);
      expect(texto('boton-siguiente-pendiente')).toContain('Plano al día');
      presionar('boton-siguiente-pendiente');
      expect(p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(2, OTRO));
    });

    it('tocar la 2 de Planta en el plano la busca en el servidor de Planta (plano + número), no en el de Almacén', () => {
      rnTools.setWindowDimensions(411, 914);
      // El borrador solo conoce las de Almacén; las del servidor de Planta (con otros ids) aún no están en él.
      const { p } = dosPlantas([revisada(1), revisada(2)], { estacionSeleccionada: null });
      testRuntime.render(RecorridoEstaciones, p);
      irAPlanta();
      medirVisor();
      (p.mapa!.onVincular as ReturnType<typeof vi.fn>).mockClear();
      tocarMapa(320, 210); // la 2 del plano de Planta
      const estacionPlanta = servidorOtro[1];
      expect(p.mapa!.onVincular).toHaveBeenLastCalledWith(OTRO, [expect.objectContaining({ numero: 2, estacionId: estacionPlanta.estacionId })]);
      expect(p.onSeleccionarEstacion).toHaveBeenLastCalledWith(clave(2, OTRO));
    });

    it('las del servidor de un plano se vinculan aunque el borrador ya tenga el mismo número en otro plano', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = dosPlantas([revisada(1), revisada(2)], { estacionSeleccionada: null });
      testRuntime.render(RecorridoEstaciones, p);
      irAPlanta();
      expect(p.mapa!.onVincular).toHaveBeenLastCalledWith(OTRO, [
        expect.objectContaining({ numero: 1, estacionId: servidorOtro[0].estacionId }),
        expect.objectContaining({ numero: 2, estacionId: servidorOtro[1].estacionId }),
      ]);
    });

    it('dos estaciones con la misma clave (borrador viejo) no hacen fallar el recorrido', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = dosPlantas([revisada(2), revisada(2)], { estacionSeleccionada: clave(2, PLANO) });
      expect(() => testRuntime.render(RecorridoEstaciones, p)).not.toThrow();
      expect(testRuntime.queryByTestId('estacion-card-2')).not.toBeNull();
    });
  });

  describe('cerrar la ficha (celular)', () => {
    it('✕ de 48 dp suelta la estación en Plano', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      const boton = testRuntime.getByTestId('boton-cerrar-ficha');
      expect(boton.props.accessibilityLabel).toBe('Cerrar ficha');
      expect(boton.props.hitSlop).toBe(6);
      const estilo = [boton.props.style].flat(5) as { width?: number; height?: number }[];
      expect(estilo.some((x) => x && x.width === 48 && x.height === 48)).toBe(true);
      expect(iconos('boton-cerrar-ficha')).toContain('X');
      presionar('boton-cerrar-ficha');
      expect(p.onDeseleccionarEstacion).toHaveBeenCalledTimes(1);
    });

    it('✕ también está en la vista Lista', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      presionar('boton-vista');
      presionar('boton-cerrar-ficha');
      expect(p.onDeseleccionarEstacion).toHaveBeenCalledTimes(1);
    });

    it('al soltar la estación, el panel vuelve a la franja', () => {
      rnTools.setWindowDimensions(411, 914);
      const { p } = props({}, [pendiente(1), pendiente(2)]);
      testRuntime.render(RecorridoEstaciones, p);
      testRuntime.render(RecorridoEstaciones, { ...p, estacionSeleccionada: null });
      expect(testRuntime.queryByTestId('boton-cerrar-ficha')).toBeNull();
      expect((testRuntime.getByTestId('recorrido-zona-panel').props.style as { minHeight?: number }).minHeight).toBe(48);
    });

    it('en tablet no se muestra: el panel es fijo', () => {
      rnTools.setWindowDimensions(1024, 1366);
      testRuntime.render(RecorridoEstaciones, props({}, [pendiente(1)]).p);
      expect(testRuntime.queryByTestId('boton-cerrar-ficha')).toBeNull();
    });
  });
});
