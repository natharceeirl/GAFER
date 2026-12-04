/**
 * Geometría del plano en pantalla. Las posiciones de las estaciones se guardan normalizadas (0 a 1) respecto a la
 * imagen: no dependen del zoom, del desplazamiento ni del tamaño de la pantalla.
 *
 * Sistema de coordenadas: la imagen se dibuja ajustada al visor (`RectImagen`) y el conjunto se transforma con
 * `VistaMapa` (traslación + escala), igual que el `Group` de Skia: pantalla = contenido * escala + traslación.
 */
export interface VistaMapa {
  tx: number;
  ty: number;
  escala: number;
}

export interface RectImagen {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface PuntoNormalizado {
  x: number;
  y: number;
}

export const ESCALA_MIN = 1;
export const ESCALA_MAX = 6;
/** Toque mínimo de 44 pt de lado: radio de 22 pt en pantalla, sin importar el zoom. */
export const RADIO_TOQUE_PT = 22;

export const VISTA_INICIAL: VistaMapa = { tx: 0, ty: 0, escala: 1 };

const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Imagen ajustada (sin recortar) y centrada dentro del visor. */
export function ajustarImagen(visorAncho: number, visorAlto: number, imgAncho: number, imgAlto: number): RectImagen {
  if (visorAncho <= 0 || visorAlto <= 0 || imgAncho <= 0 || imgAlto <= 0) {
    return { x: 0, y: 0, ancho: Math.max(visorAncho, 0), alto: Math.max(visorAlto, 0) };
  }
  const factor = Math.min(visorAncho / imgAncho, visorAlto / imgAlto);
  const ancho = imgAncho * factor;
  const alto = imgAlto * factor;
  return { x: (visorAncho - ancho) / 2, y: (visorAlto - alto) / 2, ancho, alto };
}

/** Punto de pantalla (toque) a posición normalizada sobre la imagen, siempre dentro de 0..1. */
export function pantallaANormalizado(px: number, py: number, vista: VistaMapa, rect: RectImagen): PuntoNormalizado {
  const cx = (px - vista.tx) / vista.escala;
  const cy = (py - vista.ty) / vista.escala;
  return {
    x: limitar((cx - rect.x) / rect.ancho, 0, 1),
    y: limitar((cy - rect.y) / rect.alto, 0, 1),
  };
}

/**
 * Punto del contenido (coordenadas de la imagen ajustada, sin cámara) a pantalla: x*escala+tx. Es la misma cuenta que
 * hace el `Group` escalado; los marcadores no se escalan y solo usan esta proyección para su posición.
 */
export function contenidoAPantalla(cx: number, cy: number, vista: VistaMapa): { x: number; y: number } {
  'worklet';
  return { x: cx * vista.escala + vista.tx, y: cy * vista.escala + vista.ty };
}

/** Posición normalizada a punto de pantalla. */
export function normalizadoAPantalla(pos: PuntoNormalizado, vista: VistaMapa, rect: RectImagen): { x: number; y: number } {
  return {
    x: (rect.x + pos.x * rect.ancho) * vista.escala + vista.tx,
    y: (rect.y + pos.y * rect.alto) * vista.escala + vista.ty,
  };
}

/** ¿El toque cae dentro de la imagen? (un toque fuera de ella no coloca estaciones). */
export function tocaImagen(px: number, py: number, vista: VistaMapa, rect: RectImagen): boolean {
  const cx = (px - vista.tx) / vista.escala;
  const cy = (py - vista.ty) / vista.escala;
  return cx >= rect.x && cx <= rect.x + rect.ancho && cy >= rect.y && cy <= rect.y + rect.alto;
}

/** Estación más cercana al toque dentro del radio táctil, o null. */
export function estacionTocada(
  px: number,
  py: number,
  marcadores: ReadonlyArray<{ numero: number; posicion: PuntoNormalizado }>,
  vista: VistaMapa,
  rect: RectImagen,
  radio = RADIO_TOQUE_PT,
): number | null {
  let mejor: number | null = null;
  let mejorDist = radio;
  for (const m of marcadores) {
    const p = normalizadoAPantalla(m.posicion, vista, rect);
    const d = Math.hypot(p.x - px, p.y - py);
    if (d <= mejorDist) {
      mejorDist = d;
      mejor = m.numero;
    }
  }
  return mejor;
}

/** Acota la escala y evita que la imagen salga del visor (siempre queda al menos parte visible). */
export function limitarVista(vista: VistaMapa, visorAncho: number, visorAlto: number): VistaMapa {
  const escala = limitar(vista.escala, ESCALA_MIN, ESCALA_MAX);
  const minTx = visorAncho - visorAncho * escala;
  const minTy = visorAlto - visorAlto * escala;
  return { escala, tx: limitar(vista.tx, minTx, 0), ty: limitar(vista.ty, minTy, 0) };
}

/** Nueva vista tras cambiar la escala manteniendo fijo el punto focal (centro del pellizco). */
export function zoomEnPunto(vista: VistaMapa, nuevaEscala: number, focalX: number, focalY: number): VistaMapa {
  const escala = limitar(nuevaEscala, ESCALA_MIN, ESCALA_MAX);
  const cx = (focalX - vista.tx) / vista.escala;
  const cy = (focalY - vista.ty) / vista.escala;
  return { escala, tx: focalX - cx * escala, ty: focalY - cy * escala };
}

/** Si el zoom ya es al menos este, enfocar una estación solo centra (no acerca más). */
export const ESCALA_ENFOQUE_CONSERVAR = 1.5;
/** Zoom al que se lleva el plano al enfocar una estación cuando estaba más alejado que el umbral. */
export const ESCALA_ENFOQUE_OBJETIVO = 2;

/**
 * Zoom con el que se enfoca una estación. Nunca acerca más de lo necesario: con zoom manual del usuario o con
 * un zoom ya >= 1.5x solo se centra; si estaba más alejado se lleva a 2x (en celular más zoom hace que un marcador
 * llene casi todo el visor).
 */
export function escalaParaEnfocar(escalaActual: number, zoomManual: boolean): number {
  if (zoomManual || escalaActual >= ESCALA_ENFOQUE_CONSERVAR) return escalaActual;
  return Math.max(escalaActual, ESCALA_ENFOQUE_OBJETIVO);
}

/**
 * Vista que deja la posición normalizada en el centro del visor, con al menos `escalaMinima` de zoom (a 1x el plano
 * entero ya está a la vista y centrar no movería nada). Se acota como cualquier vista: no deja salir la imagen.
 */
export function vistaCentradaEn(
  pos: PuntoNormalizado,
  rect: RectImagen,
  visorAncho: number,
  visorAlto: number,
  escalaActual: number,
  escalaMinima: number,
): VistaMapa {
  const escala = limitar(Math.max(escalaActual, escalaMinima), ESCALA_MIN, ESCALA_MAX);
  const cx = rect.x + pos.x * rect.ancho;
  const cy = rect.y + pos.y * rect.alto;
  return limitarVista({ escala, tx: visorAncho / 2 - cx * escala, ty: visorAlto / 2 - cy * escala }, visorAncho, visorAlto);
}
