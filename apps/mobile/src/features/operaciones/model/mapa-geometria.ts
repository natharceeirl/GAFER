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

/**
 * Acota la escala y evita que la imagen salga del visor (siempre queda al menos parte visible). Con una escala menor
 * que 1 (la de `vistaGeneral`) el plano entero cabe con holgura y queda centrado.
 */
export function limitarVista(vista: VistaMapa, visorAncho: number, visorAlto: number, escalaMinima = ESCALA_MIN): VistaMapa {
  const escala = limitar(vista.escala, escalaMinima, ESCALA_MAX);
  const libreX = visorAncho - visorAncho * escala;
  const libreY = visorAlto - visorAlto * escala;
  if (escala < 1) return { escala, tx: libreX / 2, ty: libreY / 2 };
  return { escala, tx: limitar(vista.tx, libreX, 0), ty: limitar(vista.ty, libreY, 0) };
}

/** La vista general nunca aleja el plano más que esto, aunque una estación quede justo en la esquina. */
const ESCALA_GENERAL_MIN = 0.6;

/**
 * Vista de todo el plano con cada estación entera: la de siempre (1x) o, si alguna queda a menos de `margen` del borde
 * del visor, la misma alejada lo justo para que quepa. Los marcadores no cambian de tamaño con el zoom.
 */
export function vistaGeneral(
  posiciones: readonly PuntoNormalizado[],
  rect: RectImagen,
  visorAncho: number,
  visorAlto: number,
  margen: number,
): VistaMapa {
  if (visorAncho <= 0 || visorAlto <= 0) return VISTA_INICIAL;
  let escala = 1;
  for (const pos of posiciones) {
    const dx = Math.abs(rect.x + pos.x * rect.ancho - visorAncho / 2);
    const dy = Math.abs(rect.y + pos.y * rect.alto - visorAlto / 2);
    if (dx > 0) escala = Math.min(escala, (visorAncho / 2 - margen) / dx);
    if (dy > 0) escala = Math.min(escala, (visorAlto / 2 - margen) / dy);
  }
  if (escala >= 1) return VISTA_INICIAL;
  const minima = Math.max(escala, ESCALA_GENERAL_MIN);
  return limitarVista({ escala: minima, tx: 0, ty: 0 }, visorAncho, visorAlto, minima);
}

/** Nueva vista tras cambiar la escala manteniendo fijo el punto focal (centro del pellizco). */
export function zoomEnPunto(vista: VistaMapa, nuevaEscala: number, focalX: number, focalY: number, escalaMinima = ESCALA_MIN): VistaMapa {
  const escala = limitar(nuevaEscala, escalaMinima, ESCALA_MAX);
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
 * llene casi todo el visor). `tope` (ver `escalaQueMuestraVecinas`) limita el zoom automático para que las estaciones
 * vecinas sigan a la vista; si un enfoque anterior ya había acercado más, se aleja hasta el tope. El zoom manual
 * nunca se toca.
 */
export function escalaParaEnfocar(escalaActual: number, zoomManual: boolean, tope = Infinity): number {
  if (zoomManual) return escalaActual;
  const objetivo = escalaActual >= ESCALA_ENFOQUE_CONSERVAR ? escalaActual : ESCALA_ENFOQUE_OBJETIVO;
  return Math.max(ESCALA_MIN, Math.min(objetivo, tope));
}

/** Estaciones vecinas que deben quedar a la vista al enfocar una. */
export const VECINAS_A_LA_VISTA = 2;
/** Margen (dp) entre una vecina y el borde del visor: su marcador se ve entero. */
export const MARGEN_VECINA_DP = 32;

/**
 * Mayor zoom con el que, centrada la estación en `pos`, sus `VECINAS_A_LA_VISTA` vecinas más cercanas siguen dentro
 * del visor (con `MARGEN_VECINA_DP` de margen). Sin vecinas no hay tope (Infinity); nunca baja de `ESCALA_MIN`.
 */
export function escalaQueMuestraVecinas(
  pos: PuntoNormalizado,
  vecinas: readonly PuntoNormalizado[],
  rect: RectImagen,
  visorAncho: number,
  visorAlto: number,
): number {
  if (vecinas.length === 0 || rect.ancho <= 0 || rect.alto <= 0) return Infinity;
  const libreX = Math.max(visorAncho / 2 - MARGEN_VECINA_DP, 0);
  const libreY = Math.max(visorAlto / 2 - MARGEN_VECINA_DP, 0);
  const cercanas = vecinas
    .map((v) => ({ dx: Math.abs(v.x - pos.x) * rect.ancho, dy: Math.abs(v.y - pos.y) * rect.alto }))
    .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))
    .slice(0, VECINAS_A_LA_VISTA);
  let tope = Infinity;
  for (const { dx, dy } of cercanas) {
    if (dx > 0) tope = Math.min(tope, libreX / dx);
    if (dy > 0) tope = Math.min(tope, libreY / dy);
  }
  return Math.max(ESCALA_MIN, tope);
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
