import { createPicture, matchFont, PaintStyle, Skia, type SkPicture } from '@shopify/react-native-skia';
import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO } from '@gafer/contracts';
import type { ColorAura, ColorIcono } from '@gafer/contracts';
import type { MarcadorMapa } from '../../model/mapa-estaciones';
import type { RectImagen } from '../../model/mapa-geometria';

/** Radio del ícono en unidades del plano (se agranda con el zoom). El toque táctil es aparte (44 pt en pantalla). */
export const RADIO_ICONO = 14;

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

/**
 * Dibuja todas las estaciones en un SkPicture inmutable (técnica validada en el spike): durante pan y zoom no hay
 * diff de React, solo se transforma la imagen ya grabada. `excluir` omite la estación que se está arrastrando.
 * Leyenda de GAFER (GAF-102): triángulo = tipo de dispositivo, círculo inscrito = estado en la visita.
 */
export function crearPictureMarcadores(
  marcadores: readonly MarcadorMapa[],
  rect: RectImagen,
  seleccionada: number | null,
  excluir: number | null,
  anchoLienzo: number,
  altoLienzo: number,
): SkPicture | null {
  if (typeof createPicture !== 'function') return null;
  return createPicture((canvas) => {
    const fuente = matchFont({ fontFamily: 'sans-serif', fontSize: 15, fontWeight: 'bold' });
    const resalte = pintura('#ffd400');
    const R = RADIO_ICONO;

    for (const m of marcadores) {
      if (m.numero === excluir) continue;
      const { x, y } = centroMarcador(m, rect);
      const aura = COLOR_AURA[m.colorAura];
      if (aura) canvas.drawCircle(x, y, R * 2.4, pintura(aura));
      const relleno = pintura(colorRellenoMarcador(m));
      const rTri = R * 1.9;
      const rCirculo = rTri * PROPORCION_CIRCULO;

      if (m.numero === seleccionada) canvas.drawCircle(x, y, rTri + 6, resalte);
      // Triángulo del color del tipo de dispositivo (punta arriba) con el círculo del estado en la visita inscrito.
      const media = rTri * Math.sin(Math.PI / 3);
      const triangulo = Skia.Path.Make();
      triangulo.moveTo(x, y - rTri);
      triangulo.lineTo(x + media, y + rTri / 2);
      triangulo.lineTo(x - media, y + rTri / 2);
      triangulo.close();
      canvas.drawPath(triangulo, pintura(LEYENDA_TIPO_DISPOSITIVO[m.tipoDispositivo].color));
      canvas.drawPath(triangulo, pintura('#1c1c1c', PaintStyle.Stroke, 2));
      canvas.drawCircle(x, y, rCirculo, relleno);
      canvas.drawCircle(x, y, rCirculo, pintura('#1c1c1c', PaintStyle.Stroke, 1.5));
      const texto = String(m.numero);
      const ancho = fuente.measureText(texto).width;
      canvas.drawText(texto, x - ancho / 2, y + 5, pintura(colorNumeroMarcador(m)), fuente);
      if (m.reubicada) canvas.drawCircle(x + R, y - R, 4.5, resalte);
    }
  }, Skia.XYWHRect(0, 0, anchoLienzo, altoLienzo));
}
