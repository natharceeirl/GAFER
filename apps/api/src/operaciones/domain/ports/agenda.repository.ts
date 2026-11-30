import { VisitaAgenda } from '@gafer/contracts';

export const AGENDA_REPOSITORY = Symbol('AGENDA_REPOSITORY');

export interface FiltroAgenda {
  /** AAAA-MM-DD */
  fecha: string;
  /** Si se indica, solo sus visitas y las abiertas (sin técnico titular); si no, todas las del día. */
  tecnicoId?: string;
}

export interface AgendaRepository {
  listarVisitas(filtro: FiltroAgenda): Promise<VisitaAgenda[]>;
}
