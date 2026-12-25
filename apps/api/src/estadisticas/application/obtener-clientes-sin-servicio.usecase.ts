import { Inject, Injectable } from '@nestjs/common';
import { ClientesSinServicioQuery, ClientesSinServicioResponse, REGLAS_ALERTAS } from '@gafer/contracts';
import { PANEL_ESTADISTICAS_REPOSITORY, PanelEstadisticasRepository } from '../domain/ports/panel-estadisticas.repository';
import { clientesSinServicio } from '../domain/clientes-sin-servicio';
import { fechaHoyLima } from '../../shared/fecha-hoy';

/** Spec §10.1: clientes activos sin servicio en 90 días o más, con el filtro opcional de tipo de servicio. */
@Injectable()
export class ObtenerClientesSinServicioUseCase {
  constructor(@Inject(PANEL_ESTADISTICAS_REPOSITORY) private readonly repo: PanelEstadisticasRepository) {}

  async ejecutar(consulta: ClientesSinServicioQuery, hoy: string = fechaHoyLima()): Promise<ClientesSinServicioResponse> {
    const filas = await this.repo.clientesUltimoServicio(consulta.tipoServicio);
    return {
      hoy,
      diasUmbral: REGLAS_ALERTAS.diasClienteSinServicio,
      tipoServicio: consulta.tipoServicio ?? null,
      clientes: clientesSinServicio(filas, hoy),
    };
  }
}
