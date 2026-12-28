import type { ColorAura } from './estacion';

/**
 * Mapa de calor del aura (spec §5.3–§5.4), compartido por la web, la app y el PDF del reporte.
 *
 * Cada estación con aura activa aporta una mancha gaussiana pesada por su nivel (ROJO > NARANJA > AMARILLO > VERDE;
 * SIN_COLOR no aporta nada). Las manchas se suman: dos estaciones próximas con aura activa colorean también el área
 * entre ellas, y la intensidad disminuye progresivamente con la distancia. El radio de la mancha sigue la separación
 * típica entre estaciones del plano (mediana de la distancia al vecino más cercano), acotado a la escala del plano: un
 * plano con estaciones juntas da manchas chicas que se funden; uno con estaciones separadas, manchas más grandes.
 *
 * Todo está en un mismo sistema de coordenadas isótropo (las mismas unidades en x y en y) que elige quien dibuja:
 * unidades del plano, píxeles del lienzo o puntos del PDF.
 */

export interface PuntoCalor {
  x: number;
  y: number;
}

export interface FocoCalor extends PuntoCalor {
  colorAura: ColorAura;
}

export type NivelCalor = Exclude<ColorAura, 'SIN_COLOR'>;
export type Rgb = readonly [number, number, number];
export type PaletaCalor = Readonly<Record<NivelCalor, Rgb>>;

/** Colores del aura (los del mapa web en tema claro y del PDF). */
export const PALETA_CALOR: PaletaCalor = {
  VERDE: [0x05, 0x61, 0x38],
  AMARILLO: [0x93, 0x70, 0x1c],
  NARANJA: [0xb3, 0x50, 0x1e],
  ROJO: [0x9c, 0x2c, 0x21],
};

/** Cuánto aporta cada nivel a la densidad: a mayor severidad, más peso. Una estación sin aura no irradia. */
export const PESO_CALOR: Readonly<Record<ColorAura, number>> = {
  SIN_COLOR: 0,
  VERDE: 0.6,
  AMARILLO: 0.72,
  NARANJA: 0.85,
  ROJO: 1,
};

/** Opacidad máxima del campo según el nivel: ROJO y NARANJA tiñen fuerte; VERDE, apenas. */
export const OPACIDAD_CALOR: Readonly<Record<NivelCalor, number>> = {
  VERDE: 0.4,
  AMARILLO: 0.55,
  NARANJA: 0.7,
  ROJO: 0.8,
};

const NIVELES: readonly NivelCalor[] = ['VERDE', 'AMARILLO', 'NARANJA', 'ROJO'];
const ORDEN: Readonly<Record<ColorAura, number>> = { SIN_COLOR: 0, VERDE: 1, AMARILLO: 2, NARANJA: 3, ROJO: 4 };

/** Proporción entre el radio (sigma) de la mancha y la separación típica entre estaciones. */
export const FACTOR_RADIO_CALOR = 0.45;
/** Límites del radio respecto de la escala del plano: ni un punto perdido ni una mancha que tape todo. */
export const RADIO_CALOR_MIN = 0.05;
export const RADIO_CALOR_MAX = 0.12;
/** Radio con menos de dos estaciones (no hay separación que medir). */
export const RADIO_CALOR_POR_DEFECTO = 0.08;
/** Más allá de este múltiplo del radio la mancha ya no aporta color visible. */
const ALCANCE = 3.2;
/**
 * Curva de la densidad a opacidad: llega al tope con `TOPE_DENSIDAD` (una estación ROJA sola lo alcanza en su centro; varias juntas
 * lo alcanzan sin pasarse) y el exponente afina la caída, para que la mancha tenga borde y no vele todo el plano.
 */
const TOPE_DENSIDAD = 0.5;
const CURVA = 1.6;
/** Por debajo de esta opacidad el píxel queda transparente (sin velo en todo el plano). */
const OPACIDAD_MINIMA = 0.02;

/**
 * Radio (sigma de la gaussiana) del mapa de calor en las unidades de `posiciones`: `FACTOR_RADIO_CALOR` por la mediana
 * de la distancia de cada estación a su vecina más cercana, acotado entre `RADIO_CALOR_MIN` y `RADIO_CALOR_MAX` de
 * `escala` (el lado típico del plano en esas mismas unidades). `posiciones` son TODAS las estaciones del plano, tengan o
 * no aura: la separación describe el plano, no el nivel de consumo.
 */
export function radioDeCalor(posiciones: readonly PuntoCalor[], escala: number): number {
  const min = RADIO_CALOR_MIN * escala;
  const max = RADIO_CALOR_MAX * escala;
  const vecinas: number[] = [];
  for (let i = 0; i < posiciones.length; i++) {
    let menor = Infinity;
    for (let j = 0; j < posiciones.length; j++) {
      if (i === j) continue;
      const d = Math.hypot(posiciones[i].x - posiciones[j].x, posiciones[i].y - posiciones[j].y);
      // Dos estaciones en el mismo lugar no dicen nada de la separación.
      if (d > 0 && d < menor) menor = d;
    }
    if (Number.isFinite(menor)) vecinas.push(menor);
  }
  if (vecinas.length === 0) return RADIO_CALOR_POR_DEFECTO * escala;
  vecinas.sort((a, b) => a - b);
  const medio = Math.floor(vecinas.length / 2);
  const mediana = vecinas.length % 2 ? vecinas[medio] : (vecinas[medio - 1] + vecinas[medio]) / 2;
  return Math.min(max, Math.max(min, FACTOR_RADIO_CALOR * mediana));
}

/** Densidad acumulada en un punto y nivel de aura medio (1 VERDE .. 4 ROJO, ponderado por el aporte de cada foco). */
export interface MuestraCalor {
  densidad: number;
  nivel: number;
}

/** El campo en un punto: suma de las gaussianas de cada foco con aura, pesadas por su nivel. */
export function calorEnPunto(focos: readonly FocoCalor[], radio: number, punto: PuntoCalor): MuestraCalor {
  const dosSigma2 = 2 * radio * radio;
  let densidad = 0;
  let suma = 0;
  for (const f of focos) {
    const peso = PESO_CALOR[f.colorAura];
    if (peso === 0) continue;
    const dx = punto.x - f.x;
    const dy = punto.y - f.y;
    const aporte = peso * Math.exp(-(dx * dx + dy * dy) / dosSigma2);
    densidad += aporte;
    suma += aporte * ORDEN[f.colorAura];
  }
  return { densidad, nivel: densidad > 0 ? suma / densidad : 0 };
}

/** Color RGBA (alfa 0..1) de una muestra del campo: el tono sigue el nivel medio y la opacidad, la densidad. */
export function colorDelCalor(muestra: MuestraCalor, paleta: PaletaCalor = PALETA_CALOR): [number, number, number, number] {
  if (muestra.densidad <= 0 || muestra.nivel < 1) return [0, 0, 0, 0];
  const n = Math.min(4, muestra.nivel);
  const i = Math.min(NIVELES.length - 2, Math.floor(n) - 1);
  const t = n - (i + 1);
  const a = paleta[NIVELES[i]];
  const b = paleta[NIVELES[i + 1]];
  const opacidadMax = OPACIDAD_CALOR[NIVELES[i]] + (OPACIDAD_CALOR[NIVELES[i + 1]] - OPACIDAD_CALOR[NIVELES[i]]) * t;
  const saturacion = Math.pow(Math.min(1, muestra.densidad / TOPE_DENSIDAD), CURVA);
  const alfa = opacidadMax * saturacion;
  if (alfa < OPACIDAD_MINIMA) return [0, 0, 0, 0];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, alfa];
}

export interface OpcionesRasterCalor {
  focos: readonly FocoCalor[];
  /** Radio (sigma) en las unidades de los focos; ver `radioDeCalor`. */
  radio: number;
  /** Área cubierta por la grilla, en las unidades de los focos: de (0, 0) a (ancho, alto). */
  ancho: number;
  alto: number;
  /** Tamaño de la grilla (pequeña: quien dibuja la escala con suavizado). */
  columnas: number;
  filas: number;
  paleta?: PaletaCalor;
}

/**
 * El campo muestreado en una grilla de `columnas` × `filas` (centro de cada celda), como píxeles RGBA de 8 bits sin
 * premultiplicar, fila por fila. Cada foco solo recorre las celdas a su alcance: 100 estaciones en una grilla de
 * 256 × 256 caben holgadas en el presupuesto de un cuadro.
 */
export function rasterizarCalor({ focos, radio, ancho, alto, columnas, filas, paleta = PALETA_CALOR }: OpcionesRasterCalor): Uint8ClampedArray {
  const pixeles = new Uint8ClampedArray(columnas * filas * 4);
  if (columnas <= 0 || filas <= 0 || ancho <= 0 || alto <= 0 || radio <= 0) return pixeles;
  const densidad = new Float32Array(columnas * filas);
  const nivel = new Float32Array(columnas * filas);
  const celdaX = ancho / columnas;
  const celdaY = alto / filas;
  const dosSigma2 = 2 * radio * radio;
  const alcance = ALCANCE * radio;

  // La gaussiana es separable: exp(-(dx² + dy²) / 2σ²) = ex(dx) · ey(dy). Por foco se calculan las dos tiras una vez.
  const ex = new Float32Array(columnas);
  const ey = new Float32Array(filas);
  for (const f of focos) {
    const peso = PESO_CALOR[f.colorAura];
    if (peso === 0) continue;
    const orden = ORDEN[f.colorAura];
    const c0 = Math.max(0, Math.floor((f.x - alcance) / celdaX));
    const c1 = Math.min(columnas - 1, Math.ceil((f.x + alcance) / celdaX));
    const f0 = Math.max(0, Math.floor((f.y - alcance) / celdaY));
    const f1 = Math.min(filas - 1, Math.ceil((f.y + alcance) / celdaY));
    for (let col = c0; col <= c1; col++) {
      const dx = (col + 0.5) * celdaX - f.x;
      ex[col] = Math.exp(-(dx * dx) / dosSigma2);
    }
    for (let fila = f0; fila <= f1; fila++) {
      const dy = (fila + 0.5) * celdaY - f.y;
      ey[fila] = peso * Math.exp(-(dy * dy) / dosSigma2);
    }
    for (let fila = f0; fila <= f1; fila++) {
      const vy = ey[fila];
      const base = fila * columnas;
      for (let col = c0; col <= c1; col++) {
        const aporte = vy * ex[col];
        densidad[base + col] += aporte;
        nivel[base + col] += aporte * orden;
      }
    }
  }

  for (let k = 0; k < densidad.length; k++) {
    const d = densidad[k];
    if (d <= 0) continue;
    const [r, g, b, a] = colorDelCalor({ densidad: d, nivel: nivel[k] / d }, paleta);
    if (a === 0) continue;
    const o = k * 4;
    pixeles[o] = r;
    pixeles[o + 1] = g;
    pixeles[o + 2] = b;
    pixeles[o + 3] = Math.round(a * 255);
  }
  return pixeles;
}

/** Tamaño de grilla para un área: unas `celda` unidades por celda, sin pasar de `maximo` celdas por lado. */
export function grillaDeCalor(ancho: number, alto: number, celda: number, maximo = 256): { columnas: number; filas: number } {
  if (ancho <= 0 || alto <= 0) return { columnas: 0, filas: 0 };
  const paso = Math.max(celda, ancho / maximo, alto / maximo);
  return { columnas: Math.max(1, Math.ceil(ancho / paso)), filas: Math.max(1, Math.ceil(alto / paso)) };
}
