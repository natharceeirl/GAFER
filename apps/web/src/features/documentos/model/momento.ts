import { fechaCorta, fechaHoraLima } from '../../../shared/lib/fecha';

/** Instante ISO como fecha corta y hora de Lima: «Hoy, 09:05», «24 nov 2026, 13:30». Otro texto se devuelve igual. */
export function momentoLima(iso: string, hoy: string): string {
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) return iso;
  const [dia, hora] = fechaHoraLima(instante).split('T');
  return `${fechaCorta(dia, hoy)}, ${hora}`;
}
