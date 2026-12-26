/**
 * Punto de entrada como librería: lo que `apps/worker` importa para
 * reutilizar dominio/aplicación sin duplicar lógica de negocio.
 * No re-exporta `main.ts` a propósito — ese archivo arranca el servidor
 * HTTP al importarse, y el worker no debe levantar ese proceso.
 */
export { DocumentosModule } from './documentos/documentos.module';
export { TransicionarDocumentoUseCase } from './documentos/application/transicionar-documento.usecase';
export { CrearDocumentoUseCase } from './documentos/application/crear-documento.usecase';
export { DatabaseModule, KYSELY_DATABASE } from './database/database.module';
export { StorageModule } from './shared/infrastructure/storage/storage.module';
export { GenerarPdfDocumentoUseCase } from './documentos/application/generar-pdf-documento.usecase';
export { DOCUMENTO_REPOSITORY } from './documentos/domain/ports/documento.repository';
export { TRANSACCION } from './documentos/domain/ports/transaccion.port';
export * from './documentos/domain/ports/pdf.ports';
// Spec §8.3: el worker dibuja la vista previa (borrador) con el mismo generador y la marca "BORRADOR", y la limpia.
export { GenerarVistaPreviaUseCase } from './documentos/application/generar-vista-previa.usecase';
export { LimpiarVistasPreviasUseCase } from './documentos/application/limpiar-vistas-previas.usecase';
export * from './documentos/domain/ports/vista-previa.port';
export { conexionRedis, OPCIONES_TRABAJO_PDF, ColaPdfBullmq } from './documentos/infrastructure/adapters/cola-pdf-bullmq';
export { S3StorageService } from './shared/infrastructure/storage/s3-storage.service';
export { DocumentoRepositoryMemory } from './documentos/infrastructure/documento.repository.memory';
export { TransaccionMemory } from './documentos/infrastructure/transaccion.memory';
// GAF-63: el worker prueba el reporte de roedores contra el mismo cálculo del mapa que ve la web.
export { estadoDelMapa, type VisitaMapa, type EventoEstacion } from './mapa-murino/domain/mapa';
export { reporteRoedores, planoDelReporte } from './mapa-murino/domain/reporte-roedores';
export type { AccionCorrectivaPendiente } from './documentos/domain/reporte-roedores-programa';
