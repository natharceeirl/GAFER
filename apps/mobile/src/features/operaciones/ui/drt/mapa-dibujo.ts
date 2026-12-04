import { createPicture, matchFont, PaintStyle, Skia, type SkPicture } from '@shopify/react-native-skia';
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
 * Círculo = cebo raticida; cuadrado = otro tipo de trampa.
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
    const blanco = pintura('#ffffff');
    const borde = pintura('#0f1110');
    const resalte = pintura('#ffd400');
    const R = RADIO_ICONO;

    for (const m of marcadores) {
      if (m.numero === excluir) continue;
      const { x, y } = centroMarcador(m, rect);
      const aura = COLOR_AURA[m.colorAura];
      if (aura) canvas.drawCircle(x, y, R * 2.4, pintura(aura));
      const esCirculo = m.tipoEstacion === 'CEBO_RATICIDA';
      const relleno = pintura(COLOR_ICONO[m.colorIcono]);

      if (m.numero === seleccionada) canvas.drawCircle(x, y, R + 7, resalte);
      if (esCirculo) {
        canvas.drawCircle(x, y, R + 3, borde);
        canvas.drawCircle(x, y, R + 1.5, blanco);
        canvas.drawCircle(x, y, R, relleno);
      } else {
        canvas.drawRect(Skia.XYWHRect(x - R - 3, y - R - 3, 2 * R + 6, 2 * R + 6), borde);
        canvas.drawRect(Skia.XYWHRect(x - R - 1.5, y - R - 1.5, 2 * R + 3, 2 * R + 3), blanco);
        canvas.drawRect(Skia.XYWHRect(x - R, y - R, 2 * R, 2 * R), relleno);
      }
      const texto = String(m.numero);
      const ancho = fuente.measureText(texto).width;
      canvas.drawText(texto, x - ancho / 2, y + 5, blanco, fuente);
      if (m.reubicada) canvas.drawCircle(x + R, y - R, 4.5, resalte);
    }
  }, Skia.XYWHRect(0, 0, anchoLienzo, altoLienzo));
}
