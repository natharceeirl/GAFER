import { Module } from '@nestjs/common';
import { OperacionesController } from './infrastructure/operaciones.controller';
import { RegistrarInspeccionUseCase } from './application/registrar-inspeccion.usecase';
import { CerrarInspeccionUseCase } from './application/cerrar-inspeccion.usecase';
import { ObtenerInspeccionUseCase } from './application/obtener-inspeccion.usecase';
import { SincronizarInspeccionUseCase } from './application/sincronizar-inspeccion.usecase';
import { ObtenerDatosCorreccionUseCase } from './application/obtener-datos-correccion.usecase';
import { DATOS_CORRECCION_REPOSITORY } from './domain/ports/datos-correccion.repository';
import { KyselyDatosCorreccionRepository } from './infrastructure/adapters/kysely-datos-correccion.repository';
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
import { VisitasController } from './infrastructure/visitas.controller';
import { ProgramarVisitaUseCase } from './application/programar-visita.usecase';
import { ActualizarVisitaUseCase } from './application/actualizar-visita.usecase';
import { CancelarVisitaUseCase } from './application/cancelar-visita.usecase';
import { ConsultarProgramacionUseCase } from './application/consultar-programacion.usecase';
import { VISITA_PROGRAMACION_REPOSITORY } from './domain/ports/visita-programacion.repository';
import { KyselyVisitaProgramacionRepository } from './infrastructure/adapters/kysely-visita-programacion.repository';
import { EVIDENCIA_REPOSITORY } from './domain/ports/evidencia.repository';
import { KyselyEvidenciaRepository } from './infrastructure/adapters/kysely-evidencia.repository';
import { DocumentosModule } from '../documentos/documentos.module';
import { EmitirInformeInspeccionUseCase } from '../documentos/application/emitir-informe-inspeccion.usecase';
import { TRANSACCION } from '../documentos/domain/ports/transaccion.port';
import { INFORME_INSPECCION, TRANSACCION_CIERRE } from './domain/ports/informe-inspeccion.port';
import { ConsultarObservacionesInspeccionUseCase } from '../documentos/application/consultar-observaciones-inspeccion.usecase';
import { OBSERVACION_INSPECCION } from './domain/ports/observacion-inspeccion.port';
import { InventarioModule } from '../inventario/inventario.module';
import { DescontarConsumoInspeccionUseCase } from '../inventario/application/descontar-consumo-inspeccion.usecase';
import { DESCUENTO_INVENTARIO } from './domain/ports/descuento-inventario.port';

@Module({
  imports: [MantenimientoModule, MapaMurinoModule, DocumentosModule, InventarioModule],
  controllers: [OperacionesController, AgendaController, VisitasController],
  providers: [
    RegistrarInspeccionUseCase,
    CerrarInspeccionUseCase,
    ObtenerInspeccionUseCase,
    SincronizarInspeccionUseCase,
    ObtenerDatosCorreccionUseCase,
    ListarAgendaUseCase,
    ListarSedesAtencionUseCase,
    ProgramarVisitaUseCase,
    ActualizarVisitaUseCase,
    CancelarVisitaUseCase,
    ConsultarProgramacionUseCase,
    { provide: VISITA_PROGRAMACION_REPOSITORY, useClass: KyselyVisitaProgramacionRepository },
    { provide: SEDES_ATENCION_REPOSITORY, useClass: KyselySedesAtencionRepository },
    { provide: AGENDA_REPOSITORY, useClass: KyselyAgendaRepository },
    { provide: INSPECCION_REPOSITORY, useClass: KyselyInspeccionRepository },
    { provide: DATOS_CORRECCION_REPOSITORY, useClass: KyselyDatosCorreccionRepository },
    // Fotos y firmas sincronizadas (REGISTRO_ARCHIVO) como evidencia de la inspección.
    { provide: EVIDENCIA_REPOSITORY, useClass: KyselyEvidenciaRepository },
    // Las estaciones sincronizadas desde el campo se llevan al Mapa Murino de la visita (GAF-62).
    { provide: MAPA_SYNC_PORT, useExisting: ProyectarSyncEnMapaUseCase },
    // Cerrar la inspección emite su informe para revisión (GAF-47), en la misma transacción.
    { provide: INFORME_INSPECCION, useExisting: EmitirInformeInspeccionUseCase },
    { provide: TRANSACCION_CIERRE, useExisting: TRANSACCION },
    // Cerrar la inspección descuenta del stock lo consumido (GAF-78), en la misma transacción.
    { provide: DESCUENTO_INVENTARIO, useExisting: DescontarConsumoInspeccionUseCase },
    // El técnico ve por qué se le devolvió la inspección (GAF-48): lo sabe el historial del informe.
    { provide: OBSERVACION_INSPECCION, useExisting: ConsultarObservacionesInspeccionUseCase },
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
