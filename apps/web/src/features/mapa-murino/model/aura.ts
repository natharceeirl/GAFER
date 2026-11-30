import type { Estacion, InspeccionRegistrada } from '@gafer/contracts';

export type { InspeccionRegistrada, PorcentajeConsumo } from '@gafer/contracts';

export interface Punto {
  x: number;
  y: number;
}

/**
 * Estado único de una estación, compartido entre el lienzo (posición
 * en el plano) y la grilla de abajo (lista clicable) — una sola fuente
 * de verdad, para que las dos vistas nunca queden desincronizadas.
 */
export interface EstacionConEstado {
  estacion: Estacion;
  historial: InspeccionRegistrada[];
  posicion: Punto | null;
}
