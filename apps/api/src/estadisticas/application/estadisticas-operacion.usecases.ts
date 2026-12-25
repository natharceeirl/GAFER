import { Inject, Injectable } from '@nestjs/common';
import { ConsumoInsumosResponse, FiltroEstadisticasOperacion, ServiciosPorTipoResponse } from '@gafer/contracts';
import {
  ESTADISTICAS_OPERACION_REPOSITORY,
  EstadisticasOperacionRepository,
  FiltroInspeccionesEjecutadas,
} from '../domain/ports/estadisticas-operacion.repository';
import { calcularConsumoInsumos, calcularServiciosPorTipo } from '../domain/estadisticas-operacion';

function filtroDeConsulta(filtro: FiltroEstadisticasOperacion): FiltroInspeccionesEjecutadas {
  return {
    desde: filtro.desde,
    hasta: filtro.hasta,
    ...(filtro.clienteId ? { clienteId: filtro.clienteId } : {}),
    ...(filtro.proyectoId ? { proyectoId: filtro.proyectoId } : {}),
    ...(filtro.tecnicoId ? { tecnicoId: filtro.tecnicoId } : {}),
    ...(filtro.tipoServicio ? { tipoServicio: filtro.tipoServicio } : {}),
  };
}

/** Inspecciones ejecutadas por tipo de servicio, por mes y en total. */
@Injectable()
export class ObtenerServiciosPorTipoUseCase {
  constructor(@Inject(ESTADISTICAS_OPERACION_REPOSITORY) private readonly repo: EstadisticasOperacionRepository) {}

  async ejecutar(filtro: FiltroEstadisticasOperacion): Promise<ServiciosPorTipoResponse> {
    return calcularServiciosPorTipo(await this.repo.inspeccionesPorTipo(filtroDeConsulta(filtro)), filtro);
  }
}

/** Consumo mensual de cada insumo, en su unidad, según los insumos congelados al cerrar cada inspección. */
@Injectable()
export class ObtenerConsumoInsumosUseCase {
  constructor(@Inject(ESTADISTICAS_OPERACION_REPOSITORY) private readonly repo: EstadisticasOperacionRepository) {}

  async ejecutar(filtro: FiltroEstadisticasOperacion): Promise<ConsumoInsumosResponse> {
    return calcularConsumoInsumos(await this.repo.lineasDeConsumo(filtroDeConsulta(filtro)), filtro);
  }
}
