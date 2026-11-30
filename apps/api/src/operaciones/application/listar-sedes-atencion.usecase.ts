import { Inject, Injectable } from '@nestjs/common';
import { SedesActivasResponse } from '@gafer/contracts';
import { SEDES_ATENCION_REPOSITORY, SedesAtencionRepository } from '../domain/ports/sedes-atencion.repository';

@Injectable()
export class ListarSedesAtencionUseCase {
  constructor(@Inject(SEDES_ATENCION_REPOSITORY) private readonly repo: SedesAtencionRepository) {}

  async ejecutar(): Promise<SedesActivasResponse> {
    return { sedes: await this.repo.listarSedesActivas() };
  }
}
