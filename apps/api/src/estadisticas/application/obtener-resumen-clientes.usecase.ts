import { Inject, Injectable } from '@nestjs/common';
import { ResumenClientesQuery, ResumenClientesResponse } from '@gafer/contracts';
import { PANEL_ESTADISTICAS_REPOSITORY, PanelEstadisticasRepository } from '../domain/ports/panel-estadisticas.repository';
import { porcentajeCumplimiento } from '../domain/cumplimiento';
import { fechaHoyLima } from '../../shared/fecha-hoy';

/** GAF-71: último servicio, próxima visita, próximo vencimiento y cumplimiento de cada cliente activo. */
@Injectable()
export class ObtenerResumenClientesUseCase {
  constructor(@Inject(PANEL_ESTADISTICAS_REPOSITORY) private readonly repo: PanelEstadisticasRepository) {}

  async ejecutar(periodo: ResumenClientesQuery, hoy: string = fechaHoyLima()): Promise<ResumenClientesResponse> {
    const filas = await this.repo.resumenClientes({ desde: periodo.desde, hasta: periodo.hasta, hoy });
    return {
      desde: periodo.desde,
      hasta: periodo.hasta,
      clientes: filas.map((f) => ({ ...f, cumplimiento: porcentajeCumplimiento(f.visitasEjecutadas, f.visitasProgramadas) })),
    };
  }
}
