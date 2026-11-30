import { Inject, Injectable } from '@nestjs/common';
import { AgendaResponse } from '@gafer/contracts';
import { AGENDA_REPOSITORY, AgendaRepository } from '../domain/ports/agenda.repository';

@Injectable()
export class ListarAgendaUseCase {
  constructor(@Inject(AGENDA_REPOSITORY) private readonly repo: AgendaRepository) {}

  /** El técnico ve sus visitas y las abiertas; administración y supervisión ven todas las del día. */
  async ejecutar(fecha: string, tecnicoId?: string): Promise<AgendaResponse> {
    return { fecha, visitas: await this.repo.listarVisitas({ fecha, tecnicoId }) };
  }
}
