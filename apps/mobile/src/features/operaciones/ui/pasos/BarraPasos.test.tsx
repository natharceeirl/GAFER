import { describe, it, expect, afterEach, vi } from 'vitest';

const { testRuntime, rnTools, escucharTeclado, ocultarTeclado } = await vi.hoisted(async () => {
  const { createReactTestRuntime, createReactNativeMock } = await import('../../../../test-utils/rn-test-harness');
  const rnTools = createReactNativeMock();
  return {
    testRuntime: createReactTestRuntime(),
    rnTools,
    escucharTeclado: vi.fn<(evento: string, callback: () => void) => { remove: () => void }>(rnTools.rnMock.Keyboard.addListener),
    ocultarTeclado: vi.fn(),
  };
});

vi.mock('react', () => testRuntime.reactMock);
vi.mock('react-native', () => ({
  ...rnTools.rnMock,
  Keyboard: { addListener: escucharTeclado, dismiss: ocultarTeclado },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) => ({ type: 'SafeAreaView', props }),
}));

import { BarraPasos, type BarraPasosProps } from './BarraPasos';
import { ProgresoPasos } from './ProgresoPasos';
import type { ResumenPaso } from './tipos';
import { TOKENS } from '../../../../shared/theme/tokens';

const base = (extra: Partial<BarraPasosProps> = {}): BarraPasosProps => ({
  pasoActual: 3,
  totalPasos: 10,
  onAnterior: vi.fn(),
  onSiguiente: vi.fn(),
  onFinalizar: vi.fn(),
  onGuardarBorrador: vi.fn(),
  ...extra,
});

describe('BarraPasos de navegación directa', () => {
  const pasos: ResumenPaso[] = [
    { numero: 1, titulo: 'Datos del servicio', estado: 'completo', faltan: 0, texto: 'Completo' },
    { numero: 2, titulo: 'Herramientas y equipos', estado: 'sinRevisar', faltan: 0, texto: 'Sin revisar' },
    { numero: 3, titulo: 'Insumos y dosis', estado: 'sinRevisar', faltan: 1, texto: 'Sin revisar' },
    { numero: 4, titulo: 'Fotos de evidencia', estado: 'sinRevisar', faltan: 0, texto: 'Sin revisar' },
  ];

  afterEach(() => {
    testRuntime.unmount();
    rnTools.setWindowDimensions(400, 800);
  });

  it('muestra los estados y permite saltar a cualquier paso hacia delante o atrás sin abrir la lista', () => {
    rnTools.setWindowDimensions(320, 640);
    const onIrAlPaso = vi.fn();
    const onAbrirLista = vi.fn();
    testRuntime.render(ProgresoPasos, {
      pasoActual: 2,
      pasos,
      intentoFinalizar: false,
      listaAbierta: false,
      onAbrirLista,
      onCerrarLista: vi.fn(),
      onIrAlPaso,
    });

    const etiquetas = ['Completo', 'Prellenado', 'Pendiente', 'Opcional'];
    const abreviados = ['Listo', 'Prell.', 'Pend.', 'Opc.'];
    const iconos = ['Check', 'Pencil', 'TriangleAlert', 'Circle'];
    const colores = [TOKENS.verde, TOKENS.info, TOKENS.inkSoft, TOKENS.inkSoft];
    for (const [i, paso] of pasos.entries()) {
      const id = `segmento-paso-${paso.numero}`;
      const boton = testRuntime.getByTestId(id);
      expect(boton.type).toBe('Pressable');
      expect(estilos(id)).toContainEqual(expect.objectContaining({ minHeight: 48, minWidth: 48 }));
      expect(boton.props.accessibilityRole).toBe('button');
      expect(boton.props.accessibilityLabel).toBe(`Paso ${paso.numero}, ${paso.titulo}, ${etiquetas[i]}`);
      expect(boton.props.accessibilityState).toEqual({ selected: paso.numero === 2 });
      expect(texto(id)).toContain(abreviados[i]);
      expect(testRuntime.getIconNames(boton)).toEqual([iconos[i]]);
      const etiqueta = boton.children.find((n) => typeof n !== 'string' && n.type === 'Text');
      expect(etiqueta).toMatchObject({ props: { style: expect.arrayContaining([{ color: colores[i] }]) } });
    }

    for (const numero of [4, 1, 3, 2]) {
      (testRuntime.getByTestId(`segmento-paso-${numero}`).props.onPress as () => void)();
    }
    expect(onIrAlPaso.mock.calls).toEqual([[4], [1], [3], [2]]);
    expect(onAbrirLista).not.toHaveBeenCalled();
  });

  it.each([
    [360, 1, 6, 'Prell.'],
    [411, 1, 5, 'Prell.'],
    [800, 1, 6, 'Prellenado'],
    [1280, 1, 5, 'Prellenado'],
    [800, 2, 6, 'Prell.'],
  ])('con %i dp de ancho y letra x%i en %i pasos el estado dice «%s»', (ancho, letra, total, esperado) => {
    rnTools.setWindowDimensions(ancho, 900, letra);
    const lista: ResumenPaso[] = Array.from({ length: total }, (_, i) => ({ ...pasos[1], numero: i + 1 }));
    testRuntime.render(BarraPasos, { pasoActual: 1, pasos: lista, intentoFinalizar: false, onIrAlPaso: vi.fn() });
    expect(texto('segmento-paso-2')).toBe(`2${esperado}`);
  });

  it('al intentar finalizar, el paso pendiente conserva su texto e icono de advertencia en rojo', () => {
    rnTools.setWindowDimensions(320, 640);
    testRuntime.render(BarraPasos, { pasoActual: 2, pasos, intentoFinalizar: true, onIrAlPaso: vi.fn() });
    const pendiente = testRuntime.getByTestId('segmento-paso-3');
    expect(testRuntime.getTextContent(pendiente)).toContain('Pend.');
    expect(testRuntime.getIconNames(pendiente)).toEqual(['TriangleAlert']);
    const etiqueta = pendiente.children.find((n) => typeof n !== 'string' && n.type === 'Text');
    expect(etiqueta).toMatchObject({ props: { style: expect.arrayContaining([{ color: TOKENS.rojo }]) } });
  });

  it('la lista detallada muestra las etiquetas y conserva el salto de sus filas', () => {
    const onIrAlPaso = vi.fn();
    testRuntime.render(ProgresoPasos, {
      pasoActual: 2,
      pasos,
      intentoFinalizar: false,
      listaAbierta: true,
      onAbrirLista: vi.fn(),
      onCerrarLista: vi.fn(),
      onIrAlPaso,
    });
    expect(texto('paso-fila-1')).toContain('Completo');
    expect(texto('paso-fila-2')).toContain('Prellenado');
    expect(testRuntime.getByTestId('paso-fila-3').props.accessibilityLabel).toContain('Pendiente, Sin revisar');
    expect(texto('paso-fila-4')).toContain('Opcional');
    (testRuntime.getByTestId('paso-fila-3').props.onPress as () => void)();
    expect(onIrAlPaso).toHaveBeenCalledWith(3);
  });
});
const texto = (id: string) => testRuntime.getTextContent(testRuntime.getByTestId(id));
const estilos = (id: string) => [testRuntime.getByTestId(id).props.style].flat(5).filter(Boolean) as Record<string, unknown>[];

describe('BarraPasos en celular: una sola fila de 56 dp', () => {
  afterEach(() => {
    testRuntime.unmount();
    rnTools.reset();
    escucharTeclado.mockClear();
    ocultarTeclado.mockClear();
  });

  it('Anterior, Guardar y Siguiente comparten una fila de 56 dp y ya no repite "Paso X de N"', () => {
    rnTools.setWindowDimensions(411, 914);
    const p = base();
    testRuntime.render(BarraPasos, p);
    const fila = testRuntime.getByTestId('barra-pasos-una-fila');
    expect((fila.props.style as { height: number }).height).toBe(56);
    expect(testRuntime.queryByTestId('boton-paso-anterior')).not.toBeNull();
    expect(texto('boton-paso-anterior')).toContain('Atrás');
    expect(testRuntime.getByTestId('boton-paso-anterior').props.accessibilityLabel).toBe('Paso anterior');
    expect(texto('boton-guardar-borrador')).toBe('Guardar');
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-guardar-borrador'))).toEqual(['Save']);
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-paso-anterior'))).toEqual(['ChevronLeft']);
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-paso-siguiente'))).toEqual(['ChevronRight']);
    expect(texto('boton-paso-siguiente')).toContain('Siguiente');
    for (const id of ['boton-paso-anterior', 'boton-guardar-borrador', 'boton-paso-siguiente']) {
      expect(estilos(id)).toContainEqual(expect.objectContaining({ minHeight: 48 }));
    }
    expect(testRuntime.getTextContent()).not.toMatch(/Paso 3 de 10/);
    expect(testRuntime.getByTestId('boton-guardar-borrador').props.accessibilityLabel).toBe('Guardar borrador en el teléfono');
    (testRuntime.getByTestId('boton-guardar-borrador').props.onPress as () => void)();
    expect(p.onGuardarBorrador).toHaveBeenCalledTimes(1);
  });

  it('en el primer paso reserva el lugar de Anterior (Guardar y Siguiente no se mueven)', () => {
    rnTools.setWindowDimensions(411, 914);
    testRuntime.render(BarraPasos, base({ pasoActual: 1 }));
    expect(testRuntime.queryByTestId('boton-paso-anterior')).toBeNull();
    const fila = testRuntime.getByTestId('barra-pasos-una-fila');
    expect(fila.children).toHaveLength(3);
    const reserva = fila.children[0] as unknown as { props: { style: { flex: number } } };
    expect(reserva.props.style.flex).toBe(1);
  });

  it('en el último paso Finalizar se distingue (verde, o naranja con faltantes) y el guardado muestra su texto', () => {
    rnTools.setWindowDimensions(411, 914);
    testRuntime.render(BarraPasos, base({ pasoActual: 10 }));
    expect(testRuntime.queryByTestId('boton-paso-siguiente')).toBeNull();
    expect(texto('boton-cerrar-inspeccion')).toBe('Finalizar');
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-cerrar-inspeccion'))).toEqual(['Check']); // abreviado: el completo se cortaba en la fila de 3 botones
    expect(testRuntime.getByTestId('boton-cerrar-inspeccion').props.accessibilityLabel).toBe('Finalizar servicio');
    expect(estilos('boton-cerrar-inspeccion').some((e) => e.backgroundColor !== undefined)).toBe(true);
    testRuntime.unmount();
    const onIrAlSiguienteFaltante = vi.fn();
    testRuntime.render(BarraPasos, base({ pasoActual: 10, totalFaltantes: 4, guardandoBorrador: true, onIrAlSiguienteFaltante }));
    expect(texto('boton-cerrar-inspeccion')).toContain('Revisar (4)');
    expect(testRuntime.getIconNames(testRuntime.getByTestId('boton-cerrar-inspeccion'))).toEqual(['TriangleAlert']);
    expect(estilos('tira-faltantes')).toContainEqual(expect.objectContaining({ minHeight: 48 }));
    (testRuntime.getByTestId('tira-faltantes').props.onPress as () => void)();
    expect(onIrAlSiguienteFaltante).toHaveBeenCalledOnce();
    expect(texto('boton-guardar-borrador')).toBe('Guardando…');
    expect(testRuntime.getByTestId('boton-guardar-borrador').props.disabled).toBe(true);
  });

  it('el mensaje de guardado es un aviso flotante sobre la barra, no una fila fija', () => {
    rnTools.setWindowDimensions(411, 914);
    testRuntime.render(BarraPasos, base({ mensajeGuardado: 'Borrador guardado · 10:20' }));
    expect(texto('confirmacion-borrador-guardado')).toContain('Borrador guardado');
    const fila = testRuntime.getByTestId('barra-pasos-una-fila');
    expect((fila.props.style as { height: number }).height).toBe(56);
    const contenedor = testRuntime.findAll((n) => n.children.some((c) => typeof c !== 'string' && c.props.testID === 'confirmacion-borrador-guardado'))[0];
    expect(contenedor.props.pointerEvents).toBe('none');
    expect((contenedor.props.style as { position: string }).position).toBe('absolute');
  });

  it('al abrir el teclado, el control para ocultarlo conserva su etiqueta y mide al menos 48 dp', () => {
    testRuntime.render(BarraPasos, base());
    const [, abrirTeclado] = escucharTeclado.mock.calls.find(([evento]) => evento === 'keyboardDidShow')!;
    abrirTeclado();

    const boton = testRuntime.getByTestId('boton-ocultar-teclado');
    expect(boton.props.accessibilityLabel).toBe('Ocultar teclado');
    expect(estilos('boton-ocultar-teclado')).toContainEqual(expect.objectContaining({ minHeight: 48 }));
    (boton.props.onPress as () => void)();
    expect(ocultarTeclado).toHaveBeenCalledOnce();
  });

  it('tablet conserva las dos filas (borrador arriba, navegación abajo)', () => {
    rnTools.setWindowDimensions(1024, 1366);
    testRuntime.render(BarraPasos, base());
    expect(testRuntime.queryByTestId('barra-pasos-una-fila')).toBeNull();
    expect(texto('boton-guardar-borrador')).toBe('Guardar borrador');
    expect(estilos('boton-guardar-borrador')).toContainEqual(expect.objectContaining({ minHeight: 48 }));
    expect(testRuntime.queryByTestId('boton-paso-anterior')).not.toBeNull();
    expect(testRuntime.queryByTestId('boton-paso-siguiente')).not.toBeNull();
  });
});

describe('Celular girado: poca altura (H-032)', () => {
  const planos = (estilo: unknown) => Object.assign({}, ...[estilo].flat(5).filter(Boolean)) as Record<string, unknown>;
  const pasos: ResumenPaso[] = [1, 2, 3, 4, 5, 6].map((numero) => ({ numero, titulo: `Paso ${numero}`, estado: 'completo', faltan: 0, texto: 'Completo' }));

  afterEach(() => {
    testRuntime.unmount();
    rnTools.setWindowDimensions(400, 800);
  });

  it('el título y los pasos comparten una fila; el estado queda en el ícono y en el nombre accesible', () => {
    rnTools.setWindowDimensions(923, 411);
    const onIrAlPaso = vi.fn();
    const onAbrirLista = vi.fn();
    testRuntime.render(ProgresoPasos, { pasoActual: 2, pasos, intentoFinalizar: false, listaAbierta: false, onAbrirLista, onCerrarLista: vi.fn(), onIrAlPaso });
    expect(planos(testRuntime.getByTestId('progreso-encabezado').props.style).flexDirection).toBe('row');
    const quinto = testRuntime.getByTestId('segmento-paso-5');
    expect(quinto.props.accessibilityLabel).toBe('Paso 5, Paso 5, Completo');
    expect(testRuntime.getTextContent(quinto)).toBe('5');
    (quinto.props.onPress as () => void)();
    expect(onIrAlPaso).toHaveBeenCalledWith(5);
    (testRuntime.getByTestId('progreso-pasos').props.onPress as () => void)();
    expect(onAbrirLista).toHaveBeenCalledOnce();
  });

  it('las acciones y el aviso de datos faltantes caben en una sola fila', () => {
    rnTools.setWindowDimensions(923, 411);
    testRuntime.render(BarraPasos, base({ totalFaltantes: 2, onIrAlSiguienteFaltante: vi.fn() }));
    const fila = testRuntime.getByTestId('barra-pasos-una-fila');
    expect(planos(fila.props.style).height).toBe(52);
    for (const id of ['boton-paso-anterior', 'tira-faltantes', 'boton-guardar-borrador', 'boton-paso-siguiente']) {
      expect(testRuntime.getByTestId(id)).toBeDefined();
    }
    expect(testRuntime.getTextContent(fila)).toContain('Faltan 2 datos por completar');
  });

  it('una tableta en horizontal conserva la disposición amplia', () => {
    rnTools.setWindowDimensions(1280, 800);
    testRuntime.render(BarraPasos, base());
    expect(testRuntime.queryByTestId('barra-pasos-una-fila')).toBeNull();
  });
});
