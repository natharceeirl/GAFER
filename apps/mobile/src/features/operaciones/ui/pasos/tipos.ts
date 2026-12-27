import type { EstadoAvancePaso, EstadoPaso, ResumenPaso } from '../../model/formulario-campo';
import type { TonoStatusBadge } from '../../../../shared/ui';

export type { EstadoPaso, ResumenPaso };

export const ETIQUETA_AVANCE = {
  completo: { texto: 'Completo', abreviado: 'Listo', tono: 'ok' },
  prellenado: { texto: 'Prellenado', abreviado: 'Prell.', tono: 'info' },
  pendiente: { texto: 'Pendiente', abreviado: 'Pend.', tono: 'neutro' },
  opcional: { texto: 'Opcional', abreviado: 'Opc.', tono: 'neutro' },
} as const satisfies Record<EstadoAvancePaso, { texto: string; abreviado: string; tono: TonoStatusBadge }>;

export function textoEstadoPaso(estado: EstadoPaso, faltan: number): string {
  if (estado === 'completo') return 'Completo';
  if (estado === 'sinRevisar') return 'Sin revisar';
  return faltan === 1 ? 'Falta 1 dato' : `Faltan ${faltan > 99 ? '99+' : faltan} datos`;
}
