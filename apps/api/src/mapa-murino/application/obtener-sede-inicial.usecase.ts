import { Inject, Injectable } from '@nestjs/common';
import type { SedeInicialMapa } from '@gafer/contracts';
import { MAPA_REPOSITORY, MapaRepository } from '../domain/ports/mapa.repository';

/** Sede con que conviene abrir el Mapa Murino cuando nadie eligió una: la primera que tiene algo que mostrar. */
@Injectable()
export class ObtenerSedeInicialUseCase {
  constructor(@Inject(MAPA_REPOSITORY) private readonly repo: MapaRepository) {}

  async ejecutar(): Promise<SedeInicialMapa> {
    return { sede: await this.repo.primeraSedeConEstaciones() };
  }
}
