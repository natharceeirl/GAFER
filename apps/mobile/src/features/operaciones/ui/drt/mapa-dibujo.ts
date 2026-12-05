import { createPicture, matchFont, PaintStyle, Skia, type SkPicture } from '@shopify/react-native-skia';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import type { ColorAura, ColorIcono } from '@gafer/contracts';
import type { MarcadorMapa } from '../../model/mapa-estaciones';
import type { RectImagen } from '../../model/mapa-geometria';

/** Límites del radio base del ícono, en dp de pantalla (constante con el zoom). */
export const RADIO_ICONO_MIN = 12;
export const RADIO_ICONO_MAX = 22;

/**
 * Radio base del ícono según el ancho del lienzo: en celular (~400 dp) los marcadores se achican para que 30-100
 * estaciones no saturen el plano; en pantallas grandes se agrandan hasta el tope. El área táctil no depende de esto:
 * es siempre `RADIO_TOQUE_PT` (22 pt, 44 pt de diámetro) en pantalla, vea lo que vea el dibujo.
 */
export function radioIconoParaAncho(anchoLienzo: number): number {
  const base = Number.isFinite(anchoLienzo) && anchoLienzo > 0 ? anchoLienzo / 28 : RADIO_ICONO_MIN;
  return Math.min(RADIO_ICONO_MAX, Math.max(RADIO_ICONO_MIN, base));
}

/** Colores del ícono: verde/rojo oscuros con número blanco (legibles al sol). */
export const COLOR_ICONO: Record<ColorIcono, string> = { VERDE: '#0f6b3a', ROJO: '#b3261e' };

/** Halo de la tendencia de consumo (lo calcula el servidor): translúcido para no tapar el plano. */
export const COLOR_AURA: Record<ColorAura, string | null> = {
  SIN_COLOR: null,
  VERDE: 'rgba(34, 160, 90, 0.40)',
  AMARILLO: 'rgba(240, 190, 20, 0.45)',
  NARANJA: 'rgba(240, 120, 20, 0.45)',
  ROJO: 'rgba(220, 40, 30, 0.45)',
};

/** Relleno del círculo: el estado en la visita de la leyenda de GAFER; si el servidor no lo envía, el color del ícono. */
export function colorRellenoMarcador(m: Pick<MarcadorMapa, 'estadoVisita' | 'colorIcono'>): string {
  return m.estadoVisita ? LEYENDA_ESTADO_VISITA[m.estadoVisita].color : COLOR_ICONO[m.colorIcono];
}

/** Círculo claro (crema, amarillo pálido, celeste): el número se lee en oscuro; en los demás, en blanco. */
export function colorNumeroMarcador(m: Pick<MarcadorMapa, 'estadoVisita'>): string {
  return m.estadoVisita === 'SIN_INSPECCION' || m.estadoVisita === 'CAMBIO_CEBO' ? '#1c1c1c' : '#ffffff';
}

/** Proporción del círculo de estado respecto del triángulo del tipo de dispositivo (queda inscrito, como en la web). */
export const PROPORCION_CIRCULO = 0.5;

/** Opacidad de una estación aún no revisada en esta visita: se ve el mapa, pero se distingue de las ya revisadas. */
export const OPACIDAD_PENDIENTE = 0.42;
/** Aro gris de las estaciones pendientes: no depende solo de la atenuación para distinguirlas. */
export const COLOR_ARO_PENDIENTE = '#6b7280';
/** Aro oscuro de la estación seleccionada, sobre el resalte amarillo. */
export const COLOR_ARO_SELECCION = '#0f1110';

/** Color hex (#rrggbb) con transparencia, para atenuar sin depender de APIs de capa del lienzo. */
export function conOpacidad(hex: string, opacidad: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return `rgba(${n(0)}, ${n(2)}, ${n(4)}, ${opacidad})`;
}

export function centroMarcador(m: Pick<MarcadorMapa, 'posicion'>, rect: RectImagen): { x: number; y: number } {
  return { x: rect.x + m.posicion.x * rect.ancho, y: rect.y + m.posicion.y * rect.alto };
}

function pintura(color: string, estilo: PaintStyle = PaintStyle.Fill, ancho = 0) {
  const p = Skia.Paint();
  p.setColor(Skia.Color(color));
  p.setStyle(estilo);
  p.setAntiAlias(true);
  if (ancho > 0) p.setStrokeWidth(ancho);
  return p;
}

/** Grosor del aro amarillo de la estación seleccionada, en dp de pantalla (un aro, no un disco: no tapa el plano). */
export const GROSOR_ARO_SELECCION = 4;

/** Semilado (dp) del cuadro que contiene el dibujo de un marcador centrado en el origen (aura incluida). */
export const semiladoMarcador = (anchoLienzo: number): number => radioIconoParaAncho(anchoLienzo) * 2.4 + 10;

/**
 * Dibuja UNA estación centrada en el origen, en dp de pantalla, en un SkPicture inmutable. El lienzo lo coloca con un
 * `Group` cuyo translate sale de la cámara (ver `contenidoAPantalla`): el marcador conserva su tamaño al hacer zoom
 * y solo su posición sigue al plano. Leyenda de GAFER (GAF-102): triángulo = tipo de dispositivo, círculo inscrito =
 * estado en la visita.
 */
export function crearPictureMarcador(m: MarcadorMapa, seleccionada: boolean, anchoLienzo: number): SkPicture | null {
  if (typeof createPicture !== 'function') return null;
  const L = semiladoMarcador(anchoLienzo);
  return createPicture((canvas) => {
    const fuente = matchFont({ fontFamily: 'sans-serif', fontSize: 15, fontWeight: 'bold' });
    const resalte = pintura('#ffd400');
    const R = radioIconoParaAncho(anchoLienzo);
    const x = 0;
    const y = 0;
    const aura = COLOR_AURA[m.colorAura];
    if (aura) canvas.drawCircle(x, y, R * 2.4, pintura(aura));
    const pendiente = m.pendiente === true;
    const tinte = (color: string) => (pendiente ? conOpacidad(color, OPACIDAD_PENDIENTE) : color);
    const relleno = pintura(tinte(colorRellenoMarcador(m)));
    const rTri = R * 1.9;
    const rCirculo = rTri * PROPORCION_CIRCULO;

    if (seleccionada) {
      // Aro amarillo de 4 dp pegado al triángulo, con un fino filo oscuro por fuera para que se lea sobre cualquier plano.
      canvas.drawCircle(x, y, rTri + GROSOR_ARO_SELECCION / 2, pintura('#ffd400', PaintStyle.Stroke, GROSOR_ARO_SELECCION));
      canvas.drawCircle(x, y, rTri + GROSOR_ARO_SELECCION + 0.75, pintura(COLOR_ARO_SELECCION, PaintStyle.Stroke, 1.5));
    }
    if (pendiente) canvas.drawCircle(x, y, rTri + 2, pintura(COLOR_ARO_PENDIENTE, PaintStyle.Stroke, 3));
    // Triángulo del color del tipo de dispositivo (punta arriba) con el círculo del estado en la visita inscrito.
    const media = rTri * Math.sin(Math.PI / 3);
    // PathBuilder: SkPath.close() está obsoleto desde Skia 2.6 (el aviso salía en consola en cada dibujo).
    const triangulo = Skia.PathBuilder.Make()
      .moveTo(x, y - rTri)
      .lineTo(x + media, y + rTri / 2)
      .lineTo(x - media, y + rTri / 2)
      .close()
      .detach();
    canvas.drawPath(triangulo, pintura(tinte(LEYENDA_TIPO_DISPOSITIVO[m.tipoDispositivo].color)));
    canvas.drawPath(triangulo, pintura(tinte('#1c1c1c'), PaintStyle.Stroke, 2));
    canvas.drawCircle(x, y, rCirculo, relleno);
    canvas.drawCircle(x, y, rCirculo, pintura(tinte('#1c1c1c'), PaintStyle.Stroke, 1.5));
    const texto = String(m.numero);
    const ancho = fuente.measureText(texto).width;
    // Pendiente: el número va en oscuro (el círculo atenuado es claro y el blanco no se leería).
    canvas.drawText(texto, x - ancho / 2, y + 5, pintura(pendiente ? '#1c1c1c' : colorNumeroMarcador(m)), fuente);
    if (m.reubicada) canvas.drawCircle(x + R, y - R, 4.5, resalte);
  }, Skia.XYWHRect(-L, -L, 2 * L, 2 * L));
}
