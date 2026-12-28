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
import { InventarioModule } from '../inventario/inventario.module';
import { ConsultarInventarioUseCase } from '../inventario/application/consultar-inventario.usecase';
import { INVENTARIO_ALERTAS } from './domain/ports/inventario-alertas.port';
import { ObtenerEstadisticasDrtUseCase } from './application/obtener-estadisticas-drt.usecase';
import { ESTADISTICAS_DRT_REPOSITORY } from './domain/ports/estadisticas-drt.repository';
import { KyselyEstadisticasDrtRepository } from './infrastructure/adapters/kysely-estadisticas-drt.repository';
import { ObtenerConsumoInsumosUseCase, ObtenerServiciosPorTipoUseCase } from './application/estadisticas-operacion.usecases';
import { ESTADISTICAS_OPERACION_REPOSITORY } from './domain/ports/estadisticas-operacion.repository';
import { KyselyEstadisticasOperacionRepository } from './infrastructure/adapters/kysely-estadisticas-operacion.repository';
import { ObtenerClientesSinServicioUseCase } from './application/obtener-clientes-sin-servicio.usecase';
import { ObtenerCarpetaClienteUseCase, ObtenerHistorialServiciosUseCase } from './application/expediente-cliente.usecases';
import { EXPEDIENTE_CLIENTE_REPOSITORY } from './domain/ports/expediente-cliente.repository';
import { KyselyExpedienteClienteRepository } from './infrastructure/adapters/kysely-expediente-cliente.repository';
import { RecomendacionesClienteUseCase } from './application/recomendaciones-cliente.usecase';
import { RECOMENDACIONES_CLIENTE_REPOSITORY } from './domain/ports/recomendaciones-cliente.repository';
import { KyselyRecomendacionesClienteRepository } from './infrastructure/adapters/kysely-recomendaciones-cliente.repository';

@Module({
  imports: [InventarioModule],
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
    // GAF-79: el panel también muestra el stock bajo y los consumos sin conversión del Inventario.
    { provide: INVENTARIO_ALERTAS, useExisting: ConsultarInventarioUseCase },
    // GAF-106: gráficos DRT, leídos de las actas DRT sincronizadas.
    ObtenerEstadisticasDrtUseCase,
    { provide: ESTADISTICAS_DRT_REPOSITORY, useClass: KyselyEstadisticasDrtRepository },
    // Servicios por tipo y consumo mensual de insumos, leídos de las inspecciones ejecutadas.
    ObtenerServiciosPorTipoUseCase,
    ObtenerConsumoInsumosUseCase,
    { provide: ESTADISTICAS_OPERACION_REPOSITORY, useClass: KyselyEstadisticasOperacionRepository },
    // Spec §10.1: clientes sin servicio en 90+ días, por tipo de servicio.
    ObtenerClientesSinServicioUseCase,
    // Spec §1 y §3: expediente acumulativo (historial completo y carpeta CLIENTE / PROYECTO / SERVICIO / AÑO).
    ObtenerHistorialServiciosUseCase,
    ObtenerCarpetaClienteUseCase,
    { provide: EXPEDIENTE_CLIENTE_REPOSITORY, useClass: KyselyExpedienteClienteRepository },
    RecomendacionesClienteUseCase,
    { provide: RECOMENDACIONES_CLIENTE_REPOSITORY, useClass: KyselyRecomendacionesClienteRepository },
  ],
})
export class EstadisticasModule {}
