import type { VisitaProgramacion } from '@gafer/contracts';
import { fechaHoraLima } from '../../../shared/lib/fecha';

export type EstadoVisitaHoy = VisitaProgramacion['estadoCampo'] | 'ATRASADO';

/**
 * Estado que el panel muestra para una visita: una PENDIENTE cuya fecha y hora previstas ya pasaron en Lima está
 * ATRASADA. En curso y en revisión se muestran tal cual.
 */
export function estadoVisitaHoy(visita: Pick<VisitaProgramacion, 'fecha' | 'hora' | 'estadoCampo'>, ahora: Date): EstadoVisitaHoy {
  if (visita.estadoCampo !== 'PENDIENTE') return visita.estadoCampo;
  return `${visita.fecha}T${visita.hora}` < fechaHoraLima(ahora) ? 'ATRASADO' : 'PENDIENTE';
}
