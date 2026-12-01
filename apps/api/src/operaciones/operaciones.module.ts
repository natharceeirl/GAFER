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
import { ListarSedesAtencionUseCase } from './application/listar-sedes-atencion.usecase';
import { SEDES_ATENCION_REPOSITORY } from './domain/ports/sedes-atencion.repository';
import { KyselySedesAtencionRepository } from './infrastructure/adapters/kysely-sedes-atencion.repository';
import { AgendaController } from './infrastructure/agenda.controller';
import { ListarAgendaUseCase } from './application/listar-agenda.usecase';
import { AGENDA_REPOSITORY } from './domain/ports/agenda.repository';
import { KyselyAgendaRepository } from './infrastructure/adapters/kysely-agenda.repository';
import { MAPA_SYNC_PORT } from './domain/ports/mapa-sync.port';
import { EVIDENCIA_REPOSITORY } from './domain/ports/evidencia.repository';
import { KyselyEvidenciaRepository } from './infrastructure/adapters/kysely-evidencia.repository';
import { DocumentosModule } from '../documentos/documentos.module';
import { EmitirInformeInspeccionUseCase } from '../documentos/application/emitir-informe-inspeccion.usecase';
import { TRANSACCION } from '../documentos/domain/ports/transaccion.port';
import { INFORME_INSPECCION, TRANSACCION_CIERRE } from './domain/ports/informe-inspeccion.port';

@Module({
  imports: [MantenimientoModule, MapaMurinoModule, DocumentosModule],
  controllers: [OperacionesController, AgendaController],
  providers: [
    RegistrarInspeccionUseCase,
    CerrarInspeccionUseCase,
    ObtenerInspeccionUseCase,
    SincronizarInspeccionUseCase,
    ListarAgendaUseCase,
    ListarSedesAtencionUseCase,
    { provide: SEDES_ATENCION_REPOSITORY, useClass: KyselySedesAtencionRepository },
    { provide: AGENDA_REPOSITORY, useClass: KyselyAgendaRepository },
    { provide: INSPECCION_REPOSITORY, useClass: KyselyInspeccionRepository },
    // Fotos y firmas sincronizadas (REGISTRO_ARCHIVO) como evidencia de la inspección.
    { provide: EVIDENCIA_REPOSITORY, useClass: KyselyEvidenciaRepository },
    // Las estaciones sincronizadas desde el campo se llevan al Mapa Murino de la visita (GAF-62).
    { provide: MAPA_SYNC_PORT, useExisting: ProyectarSyncEnMapaUseCase },
    // Cerrar la inspección emite su informe para revisión (GAF-47), en la misma transacción.
    { provide: INFORME_INSPECCION, useExisting: EmitirInformeInspeccionUseCase },
    { provide: TRANSACCION_CIERRE, useExisting: TRANSACCION },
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
