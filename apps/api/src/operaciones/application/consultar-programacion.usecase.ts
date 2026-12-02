import { Inject, Injectable } from '@nestjs/common';
import { TecnicosProgramablesResponse, VisitasFiltro, VisitasPagina } from '@gafer/contracts';
import {
  VISITA_PROGRAMACION_REPOSITORY,
  VisitaProgramacionRepository,
} from '../domain/ports/visita-programacion.repository';

/** GAF-72: lecturas de la pantalla de programación (visitas filtradas y técnicos que pueden ser titulares). */
@Injectable()
export class ConsultarProgramacionUseCase {
  constructor(@Inject(VISITA_PROGRAMACION_REPOSITORY) private readonly repo: VisitaProgramacionRepository) {}

  listarVisitas(filtro: VisitasFiltro): Promise<VisitasPagina> {
    return this.repo.listar(filtro);
  }

  async listarTecnicos(): Promise<TecnicosProgramablesResponse> {
    return { tecnicos: await this.repo.listarTecnicosActivos() };
  }
}
