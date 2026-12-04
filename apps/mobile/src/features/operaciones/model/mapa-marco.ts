import type { PlanoMapa, DatosPlanoMapa } from './mapa-murino.service';
import type { PuntoNormalizado } from './mapa-geometria';

/**
 * Planos sin foto (creados en la web antes de la imagen): el contorno `puntos` está en coordenadas de cuadrícula y las
 * estaciones, en el espacio 0..1 de `posicionEnImagen` (el servidor guarda cuadrícula = posición * 1000).
 * El `MarcoPlano` es el rectángulo (en ese espacio 0..1) que el lienzo muestra: el contorno más las estaciones ya
 * ubicadas, con un margen. El lienzo dibuja el marco completo; sus posiciones 0..1 se proyectan dentro de él.
 */
export const ESCALA_CUADRICULA = 1000;
const MARGEN_MARCO = 0.1;
const LADO_MINIMO_MARCO = 0.02;
export const MINIMO_PUNTOS_CONTORNO = 3;

export interface MarcoPlano {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export type EstadoImagenPlano = 'con-imagen' | 'cargando' | 'sin-conexion' | 'con-contorno' | 'sin-foto';

const aEspacioUnidad = (v: number) => v / ESCALA_CUADRICULA;

/** Contorno del plano (en el espacio 0..1), o null si no tiene al menos 3 puntos. */
export function contornoDelPlano(plano: Pick<PlanoMapa, 'servidor'>): PuntoNormalizado[] | null {
  const puntos = plano.servidor?.puntos ?? [];
  if (puntos.length < MINIMO_PUNTOS_CONTORNO) return null;
  return puntos.map((p) => ({ x: aEspacioUnidad(p.x), y: aEspacioUnidad(p.y) }));
}

/** El plano tiene (o debería tener) una foto: la del servidor o la tomada en el teléfono. */
export function planoTieneImagen(plano: Pick<PlanoMapa, 'servidor' | 'local'>): boolean {
  return Boolean(plano.servidor?.imagen) || Boolean(plano.local);
}

/** Qué mostrar de la base del plano. `sin-conexion` solo si hay una imagen que no se pudo descargar. */
export function estadoImagenPlano(plano: PlanoMapa, datos: DatosPlanoMapa | undefined, cargando: boolean): EstadoImagenPlano {
  if (datos?.imagenUri) return 'con-imagen';
  if (planoTieneImagen(plano)) return cargando ? 'cargando' : 'sin-conexion';
  return contornoDelPlano(plano) ? 'con-contorno' : 'sin-foto';
}

/** Marco del plano sin foto; null si el plano tiene imagen o no tiene contorno. */
export function marcoDelPlano(plano: PlanoMapa, datos: DatosPlanoMapa | undefined): MarcoPlano | null {
  if (datos?.imagenUri || planoTieneImagen(plano)) return null;
  const contorno = contornoDelPlano(plano);
  if (!contorno) return null;
  const puntos = [...contorno, ...(datos?.estaciones ?? []).flatMap((e) => (e.posicion ? [e.posicion] : []))];
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const ancho = Math.max(Math.max(...xs) - minX, LADO_MINIMO_MARCO);
  const alto = Math.max(Math.max(...ys) - minY, LADO_MINIMO_MARCO);
  const margen = Math.max(ancho, alto) * MARGEN_MARCO;
  return { x: minX - margen, y: minY - margen, ancho: ancho + 2 * margen, alto: alto + 2 * margen };
}

/** Posición 0..1 del plano a posición 0..1 dentro del marco (lo que dibuja el lienzo). */
export function aMarco(pos: PuntoNormalizado, marco: MarcoPlano): PuntoNormalizado {
  return { x: (pos.x - marco.x) / marco.ancho, y: (pos.y - marco.y) / marco.alto };
}

/** Posición dentro del marco a posición 0..1 del plano (la que se guarda y se envía), siempre dentro de 0..1. */
export function desdeMarco(pos: PuntoNormalizado, marco: MarcoPlano): PuntoNormalizado {
  const limitar = (v: number) => Math.min(1, Math.max(0, v));
  return { x: limitar(marco.x + pos.x * marco.ancho), y: limitar(marco.y + pos.y * marco.alto) };
}
