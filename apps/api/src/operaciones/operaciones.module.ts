import { Module } from '@nestjs/common';
import { OperacionesController } from './infrastructure/operaciones.controller';
import { RegistrarInspeccionUseCase } from './application/registrar-inspeccion.usecase';
import { CerrarInspeccionUseCase } from './application/cerrar-inspeccion.usecase';
import { ObtenerInspeccionUseCase } from './application/obtener-inspeccion.usecase';
import { SincronizarInspeccionUseCase } from './application/sincronizar-inspeccion.usecase';
import { INSPECCION_REPOSITORY } from './domain/ports/inspeccion.repository';
import { KyselyInspeccionRepository } from './infrastructure/adapters/kysely-inspeccion.repository';
import { MantenimientoModule } from '../mantenimiento/mantenimiento.module';
import { MapaMurinoModule } from '../mapa-murino/mapa-murino.module';
import { ProyectarSyncEnMapaUseCase } from '../mapa-murino/application/proyectar-sync-en-mapa.usecase';
import { MAPA_SYNC_PORT } from './domain/ports/mapa-sync.port';

@Module({
  imports: [MantenimientoModule, MapaMurinoModule],
  controllers: [OperacionesController],
  providers: [
    RegistrarInspeccionUseCase,
    CerrarInspeccionUseCase,
    ObtenerInspeccionUseCase,
    SincronizarInspeccionUseCase,
    { provide: INSPECCION_REPOSITORY, useClass: KyselyInspeccionRepository },
    // Las estaciones sincronizadas desde el campo se llevan al Mapa Murino de la visita (GAF-62).
    { provide: MAPA_SYNC_PORT, useExisting: ProyectarSyncEnMapaUseCase },
  ],
  exports: [
    RegistrarInspeccionUseCase,
    CerrarInspeccionUseCase,
    ObtenerInspeccionUseCase,
    SincronizarInspeccionUseCase,
    INSPECCION_REPOSITORY,
  ],
})
export class OperacionesModule {}
