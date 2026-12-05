import { LEYENDA_ESTADO_VISITA, LEYENDA_TIPO_DISPOSITIVO, estadoVisitaDeEstacion, tipoDispositivoDeEstacion } from '@gafer/contracts';
import type { Estacion, EstadoVisitaEstacion, TipoDispositivo } from '@gafer/contracts';
import type { Punto } from './aura';

/**
 * Marcador de la leyenda de GAFER (GAF-102): triángulo del color del tipo de dispositivo con el círculo del color del
 * estado en la visita inscrito. Los colores son los de los reportes de GAFER, iguales en el mapa y en el PDF.
 */

/** Distancia del centro a cada vértice del triángulo, en píxeles del lienzo. */
export const RADIO_MARCADOR = 15;
/** Radio del círculo de estado respecto del triángulo: queda inscrito (toca sus lados). */
export const PROPORCION_CIRCULO = 0.5;
/** Radio del halo propio del aura alrededor del marcador. */
export const RADIO_AURA_MARCADOR = 22;

export interface Marcador {
  tipo: TipoDispositivo;
  estado: EstadoVisitaEstacion;
  colorTipo: string;
  colorEstado: string;
  textoTipo: string;
  textoEstado: string;
}

/** Tipo y estado de la estación; las guardadas antes de GAF-102 los toman de su forma y de su ícono. */
export function marcadorDe(estacion: Estacion): Marcador {
  const tipo = tipoDispositivoDeEstacion(estacion);
  const estado = estadoVisitaDeEstacion(estacion);
  return {
    tipo,
    estado,
    colorTipo: LEYENDA_TIPO_DISPOSITIVO[tipo].color,
    colorEstado: LEYENDA_ESTADO_VISITA[estado].color,
    textoTipo: LEYENDA_TIPO_DISPOSITIVO[tipo].texto,
    textoEstado: LEYENDA_ESTADO_VISITA[estado].texto,
  };
}

/** Triángulo equilátero con la punta hacia arriba, centrado en `centro`: arriba, derecha e izquierda. */
export function verticesTriangulo(centro: Punto, radio: number): [Punto, Punto, Punto] {
  const media = radio * Math.sin(Math.PI / 3);
  return [
    { x: centro.x, y: centro.y - radio },
    { x: centro.x + media, y: centro.y + radio / 2 },
    { x: centro.x - media, y: centro.y + radio / 2 },
  ];
}

/** La leyenda nombra la trampa sin especificar solo si alguna estación la tiene. */
export function hayTrampaSinEspecificar(estaciones: readonly Estacion[]): boolean {
  return estaciones.some((e) => tipoDispositivoDeEstacion(e) === 'TRAMPA_SIN_ESPECIFICAR');
}
