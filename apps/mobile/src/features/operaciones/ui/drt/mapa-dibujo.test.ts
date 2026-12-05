import { describe, expect, it } from 'vitest';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import type { MarcadorMapa } from '../../model/mapa-estaciones';
import type { OperacionDibujo } from '../../../../test-utils/mocks/react-native-skia';
import { RADIO_TOQUE_PT } from '../../model/mapa-geometria';
import {
  colorNumeroMarcador,
  colorRellenoMarcador,
  COLOR_ICONO,
  crearPictureMarcador,
  GROSOR_ARO_SELECCION,
  radioIconoParaAncho,
  semiladoMarcador,
  RADIO_ICONO_MAX,
  RADIO_ICONO_MIN,
} from './mapa-dibujo';

const marcador = (extra: Partial<MarcadorMapa> = {}): MarcadorMapa => ({
  numero: 1,
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 0.5, y: 0.5 },
  colorIcono: 'VERDE',
  colorAura: 'SIN_COLOR',
  tipoDispositivo: 'CEBO_RATICIDA',
  enBorrador: false,
  reubicada: false,
  ...extra,
});

const operaciones = (m: MarcadorMapa[]) =>
  m.flatMap((x) => (crearPictureMarcador(x, false, 400) as unknown as { operaciones: OperacionDibujo[] }).operaciones);

describe('marcadores del plano con la leyenda de GAFER', () => {
  it('rellena el círculo según el estado en la visita y dibuja el triángulo del tipo de dispositivo', () => {
    for (const tipo of ['CEBO_RATICIDA', 'TRAMPA_GOMA', 'TRAMPA_GOLPE', 'TRAMPA_CAPTURA', 'TRAMPA_SIN_ESPECIFICAR'] as const) {
      for (const estado of ['SIN_ACTIVIDAD', 'CON_ACTIVIDAD', 'SIN_INSPECCION', 'CAMBIO_CEBO'] as const) {
        const ops = operaciones([marcador({ tipoDispositivo: tipo, estadoVisita: estado })]).filter((o) => o.estilo === 0);
        expect(ops.find((o) => o.tipo === 'ruta')?.color).toBe(LEYENDA_TIPO_DISPOSITIVO[tipo].color);
        expect(ops.find((o) => o.tipo === 'circulo')?.color).toBe(LEYENDA_ESTADO_VISITA[estado].color);
      }
    }
  });

  it('sin estado del servidor usa el color del ícono, como antes', () => {
    expect(colorRellenoMarcador(marcador({ colorIcono: 'ROJO' }))).toBe(COLOR_ICONO.ROJO);
    const ops = operaciones([marcador({ colorIcono: 'VERDE' })]).filter((o) => o.estilo === 0 && o.tipo === 'circulo');
    expect(ops[0].color).toBe(COLOR_ICONO.VERDE);
  });

  it('el número se lee en oscuro sobre los estados claros y en blanco sobre los demás', () => {
    expect(colorNumeroMarcador({ estadoVisita: 'SIN_INSPECCION' })).toBe('#1c1c1c');
    expect(colorNumeroMarcador({ estadoVisita: 'CAMBIO_CEBO' })).toBe('#1c1c1c');
    expect(colorNumeroMarcador({ estadoVisita: 'CON_ACTIVIDAD' })).toBe('#ffffff');
    expect(colorNumeroMarcador({})).toBe('#ffffff');
  });
});

describe('tamaño de los marcadores según el ancho del lienzo', () => {
  const dibujo = (ancho: number, seleccionada: number | null = null) =>
    (crearPictureMarcador(marcador(), seleccionada !== null, ancho) as unknown as { operaciones: OperacionDibujo[] }).operaciones;
  const alturaTriangulo = (ops: OperacionDibujo[]) => {
    const ruta = ops.find((o) => o.tipo === 'ruta' && o.estilo === 0)!;
    const v = (ruta.args[0] as { vertices: [number, number][] }).vertices;
    return v[1][1] - v[0][1];
  };

  it('radio base = ancho / 28 acotado entre 12 y 22', () => {
    expect(radioIconoParaAncho(411)).toBeCloseTo(411 / 28, 5);
    expect(radioIconoParaAncho(200)).toBe(RADIO_ICONO_MIN);
    expect(radioIconoParaAncho(1200)).toBe(RADIO_ICONO_MAX);
    expect(radioIconoParaAncho(0)).toBe(RADIO_ICONO_MIN);
    expect(radioIconoParaAncho(Number.NaN)).toBe(RADIO_ICONO_MIN);
  });

  it('el triángulo dibujado crece con el ancho del lienzo y mantiene los límites', () => {
    const celular = alturaTriangulo(dibujo(411));
    const tablet = alturaTriangulo(dibujo(1200));
    const minimo = alturaTriangulo(dibujo(100));
    expect(celular).toBeCloseTo((411 / 28) * 1.9 * 1.5, 5);
    expect(tablet).toBeCloseTo(RADIO_ICONO_MAX * 1.9 * 1.5, 5);
    expect(minimo).toBeCloseTo(RADIO_ICONO_MIN * 1.9 * 1.5, 5);
    expect(celular).toBeLessThan(tablet);
  });

  it('la estación seleccionada lleva un aro amarillo de 4 dp (no un disco) que rodea al triángulo, también con el radio mínimo', () => {
    for (const ancho of [100, 411, 1200]) {
      const ops = dibujo(ancho, 1);
      const rTri = radioIconoParaAncho(ancho) * 1.9;
      const aro = ops.find((o) => o.tipo === 'circulo' && o.estilo === 1 && o.color === '#ffd400')!;
      expect(aro.args[2] as number).toBeGreaterThan(rTri);
      expect(GROSOR_ARO_SELECCION).toBe(4);
      // Ningún disco amarillo lleno que tape el plano (solo el punto de "reubicada", que aquí no aplica).
      expect(ops.some((o) => o.tipo === 'circulo' && o.estilo === 0 && o.color === '#ffd400')).toBe(false);
      expect(ops.some((o) => o.tipo === 'circulo' && o.estilo === 1 && o.color === '#0f1110')).toBe(true);
    }
  });

  it('el dibujo está centrado en el origen y cabe en el cuadro del picture, sin depender del zoom ni de la posición', () => {
    const ops = dibujo(411, 1);
    const L = semiladoMarcador(411);
    for (const o of ops.filter((x) => x.tipo === 'circulo')) {
      const [cx, cy, r] = o.args as number[];
      expect(Math.abs(cx) + r).toBeLessThanOrEqual(L);
      expect(Math.abs(cy) + r).toBeLessThanOrEqual(L);
    }
  });

  it('el área táctil no depende del dibujo: radio fijo de 22 pt (44 pt de diámetro)', () => {
    expect(RADIO_TOQUE_PT * 2).toBeGreaterThanOrEqual(44);
  });
});
