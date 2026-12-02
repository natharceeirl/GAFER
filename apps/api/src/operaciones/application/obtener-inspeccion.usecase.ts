import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Inspeccion } from '../domain/inspeccion';
import {
  INSPECCION_REPOSITORY,
  InspeccionRepository,
} from '../domain/ports/inspeccion.repository';

@Injectable()
export class ObtenerInspeccionUseCase {
  constructor(
    @Inject(INSPECCION_REPOSITORY) private readonly repo: InspeccionRepository,
  ) {}

  async ejecutarPorId(id: string): Promise<Inspeccion> {
    const inspeccion = await this.repo.buscarPorId(id);
    if (!inspeccion) {
      throw new NotFoundException(`Inspección ${id} no encontrada`);
    }
    return inspeccion;
  }

  /**
   * Lo que usa la app para decidir si abre una inspección. Con `visitaId`, la inspección de esa visita (también si ya
   * se cerró, para que la app bloquee esa visita); sin visita, la inspección abierta del servicio. `null` si no hay.
   */
  async ejecutarPorServicioId(servicioId: string, visitaId?: string): Promise<Inspeccion | null> {
    return visitaId
      ? this.repo.buscarPorVisita(servicioId, visitaId)
      : this.repo.buscarAbiertaPorServicio(servicioId);
  }

  async ejecutarPorTecnico(tecnicoId: string): Promise<Inspeccion[]> {
    return this.repo.listarPorTecnico(tecnicoId);
  }

  async ejecutarTodas(): Promise<Inspeccion[]> {
    if (this.repo.listarTodas) {
      return this.repo.listarTodas();
    }
    return [];
  }
}
