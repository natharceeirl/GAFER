import { Module } from '@nestjs/common';
import { MapaMurinoController } from './infrastructure/mapa-murino.controller';
import { PlanosMapaController } from './infrastructure/planos-mapa.controller';
import { ImagenPlanoController } from './infrastructure/imagen-plano.controller';
import { LeerImagenPlanoUseCase } from './application/leer-imagen-plano.usecase';
import { SolicitarSubidaImagenPlanoUseCase } from './application/solicitar-subida-imagen-plano.usecase';
import { ConfirmarImagenPlanoUseCase } from './application/confirmar-imagen-plano.usecase';
import { UbicarEstacionEnImagenUseCase } from './application/ubicar-estacion-en-imagen.usecase';
import { IMAGEN_PLANO_REPOSITORY } from './domain/ports/imagen-plano.repository';
import { ALMACEN_IMAGEN_PLANO } from './domain/ports/almacen-imagen-plano';
import { KyselyImagenPlanoRepository } from './infrastructure/kysely-imagen-plano.repository';
import { AlmacenImagenPlanoS3 } from './infrastructure/almacen-imagen-plano.s3';
import { RegistrarInspeccionEstacionUseCase } from './application/registrar-inspeccion-estacion.usecase';
import { CrearPlanoUseCase } from './application/crear-plano.usecase';
import { ListarPlanosUseCase } from './application/listar-planos.usecase';
import { ListarVisitasPlanoUseCase } from './application/listar-visitas-plano.usecase';
import { ObtenerMapaVisitaUseCase } from './application/obtener-mapa-visita.usecase';
import { ObtenerDatosReporteRoedoresUseCase } from './application/obtener-datos-reporte-roedores.usecase';
import { RegistrarVisitaMapaUseCase } from './application/registrar-visita-mapa.usecase';
import { ObtenerEstadoMapaSyncUseCase } from './application/obtener-estado-mapa-sync.usecase';
import { ProyectarSyncEnMapaUseCase } from './application/proyectar-sync-en-mapa.usecase';
import { MAPA_SYNC_REPOSITORY } from './domain/ports/mapa-sync.repository';
import { KyselyMapaSyncRepository } from './infrastructure/kysely-mapa-sync.repository';
import { ESTACION_REPOSITORY } from './domain/ports/estacion.repository';
import { MAPA_REPOSITORY } from './domain/ports/mapa.repository';
import { EstacionRepositoryMemory } from './infrastructure/estacion.repository.memory';
import { KyselyMapaRepository } from './infrastructure/kysely-mapa.repository';

@Module({
  controllers: [MapaMurinoController, PlanosMapaController, ImagenPlanoController],
  providers: [
    RegistrarInspeccionEstacionUseCase,
    CrearPlanoUseCase,
    ListarPlanosUseCase,
    ListarVisitasPlanoUseCase,
    ObtenerMapaVisitaUseCase,
    ObtenerDatosReporteRoedoresUseCase,
    RegistrarVisitaMapaUseCase,
    ProyectarSyncEnMapaUseCase,
    ObtenerEstadoMapaSyncUseCase,
    LeerImagenPlanoUseCase,
    SolicitarSubidaImagenPlanoUseCase,
    ConfirmarImagenPlanoUseCase,
    UbicarEstacionEnImagenUseCase,
    { provide: IMAGEN_PLANO_REPOSITORY, useClass: KyselyImagenPlanoRepository },
    { provide: ALMACEN_IMAGEN_PLANO, useClass: AlmacenImagenPlanoS3 },
    { provide: MAPA_SYNC_REPOSITORY, useClass: KyselyMapaSyncRepository },
    { provide: ESTACION_REPOSITORY, useClass: EstacionRepositoryMemory },
    { provide: MAPA_REPOSITORY, useClass: KyselyMapaRepository },
  ],
  exports: [
    RegistrarInspeccionEstacionUseCase,
    CrearPlanoUseCase,
    RegistrarVisitaMapaUseCase,
    ObtenerMapaVisitaUseCase,
    ProyectarSyncEnMapaUseCase,
    // Documentos congela con esto los datos del Reporte de Inspección de Roedores (GAF-63).
    ObtenerDatosReporteRoedoresUseCase,
  ],
})
export class MapaMurinoModule {}
