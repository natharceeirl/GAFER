import { Inject, Injectable } from '@nestjs/common';
import { ResumenClientesQuery, ResumenClientesResponse } from '@gafer/contracts';
import { PANEL_ESTADISTICAS_REPOSITORY, PanelEstadisticasRepository } from '../domain/ports/panel-estadisticas.repository';
import { ESTADISTICAS_OPERACION_REPOSITORY, EstadisticasOperacionRepository } from '../domain/ports/estadisticas-operacion.repository';
import { porcentajeCumplimiento } from '../domain/cumplimiento';
import { consumosRecientesPorCliente } from '../domain/estadisticas-operacion';
import { fechaHoyLima } from '../../shared/fecha-hoy';

/**
 * GAF-71 y spec §11: último servicio, próxima visita, próximo vencimiento, cumplimiento y consumos recientes de cada
 * cliente activo; con `tipoServicio`, solo de los servicios de ese tipo.
 */
@Injectable()
export class ObtenerResumenClientesUseCase {
  constructor(
    @Inject(PANEL_ESTADISTICAS_REPOSITORY) private readonly repo: PanelEstadisticasRepository,
    @Inject(ESTADISTICAS_OPERACION_REPOSITORY) private readonly operacion: EstadisticasOperacionRepository,
  ) {}

  async ejecutar(consulta: ResumenClientesQuery, hoy: string = fechaHoyLima()): Promise<ResumenClientesResponse> {
    const periodo = { desde: consulta.desde, hasta: consulta.hasta };
    const tipo = consulta.tipoServicio ? { tipoServicio: consulta.tipoServicio } : {};
    // Las dos lecturas son independientes: una sola consulta de consumos, ya agrupada, para toda la cartera (sin N+1).
    const [filas, grupos] = await Promise.all([
      this.repo.resumenClientes({ ...periodo, hoy, ...tipo }),
      this.operacion.consumosPorCliente({ ...periodo, ...tipo }),
    ]);
    const consumos = consumosRecientesPorCliente(grupos);
    return {
      ...periodo,
      clientes: filas.map((f) => ({
        ...f,
        cumplimiento: porcentajeCumplimiento(f.visitasEjecutadas, f.visitasProgramadas),
        consumosRecientes: consumos.get(f.clienteId) ?? [],
      })),
    };
  }
}
