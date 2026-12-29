import type { EstadoAvancePaso, EstadoPaso, ResumenPaso } from '../../model/formulario-campo';
import type { TonoStatusBadge } from '../../../../shared/ui';

export type { EstadoPaso, ResumenPaso };

export const ETIQUETA_AVANCE = {
  completo: { texto: 'Completo', abreviado: 'Listo', tono: 'ok' },
  prellenado: { texto: 'Prellenado', abreviado: 'Prell.', tono: 'info' },
  pendiente: { texto: 'Pendiente', abreviado: 'Pend.', tono: 'neutro' },
  opcional: { texto: 'Opcional', abreviado: 'Opc.', tono: 'neutro' },
} as const satisfies Record<EstadoAvancePaso, { texto: string; abreviado: string; tono: TonoStatusBadge }>;

/** Ancho (dp, con letra normal) que ocupa el estado más largo, «Prellenado», con el borde y el relleno de su paso. */
const ANCHO_PASO_COMPLETO = 84;
const SEPARACION_PASOS = 4;
const MARGEN_LATERAL_PASOS = 16;

/** ¿Caben todos los pasos en una fila con el estado escrito completo? Si no, se abrevia. */
export function cabeEstadoCompleto(anchoVentana: number, totalPasos: number, escalaTexto = 1): boolean {
  if (totalPasos <= 0) return true;
  const libre = anchoVentana - MARGEN_LATERAL_PASOS - SEPARACION_PASOS * (totalPasos - 1);
  return libre / totalPasos >= ANCHO_PASO_COMPLETO * Math.max(1, escalaTexto);
}

export function textoEstadoPaso(estado: EstadoPaso, faltan: number): string {
  if (estado === 'completo') return 'Completo';
  if (estado === 'sinRevisar') return 'Sin revisar';
  return faltan === 1 ? 'Falta 1 dato' : `Faltan ${faltan > 99 ? '99+' : faltan} datos`;
}
