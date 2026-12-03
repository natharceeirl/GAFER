import { Module } from '@nestjs/common';
import { EstadisticasController } from './infrastructure/estadisticas.controller';
import { ObtenerResumenClienteUseCase } from './application/obtener-resumen-cliente.usecase';
import { ObtenerResumenClientesUseCase } from './application/obtener-resumen-clientes.usecase';
import { ObtenerControlActividadesUseCase } from './application/obtener-control-actividades.usecase';
import { ESTADISTICAS_REPOSITORY } from './domain/ports/estadisticas.repository';
import { PANEL_ESTADISTICAS_REPOSITORY } from './domain/ports/panel-estadisticas.repository';
import { EstadisticasRepositoryMemory } from './infrastructure/estadisticas.repository.memory';
import { KyselyPanelEstadisticasRepository } from './infrastructure/adapters/kysely-panel-estadisticas.repository';
import { KyselyAlertasRepository } from './infrastructure/adapters/kysely-alertas.repository';
import { ObtenerAlertasUseCase } from './application/obtener-alertas.usecase';
import { ALERTAS_REPOSITORY } from './domain/ports/alertas.repository';

@Module({
  controllers: [EstadisticasController],
  providers: [
    ObtenerResumenClienteUseCase,
    ObtenerResumenClientesUseCase,
    ObtenerControlActividadesUseCase,
    { provide: ESTADISTICAS_REPOSITORY, useClass: EstadisticasRepositoryMemory },
    // GAF-71: resumen de clientes y control de actividades, leídos de PostgreSQL.
    { provide: PANEL_ESTADISTICAS_REPOSITORY, useClass: KyselyPanelEstadisticasRepository },
    // GAF-74: alertas del panel, calculadas en cada consulta.
    ObtenerAlertasUseCase,
    { provide: ALERTAS_REPOSITORY, useClass: KyselyAlertasRepository },
  ],
})
export class EstadisticasModule {}
