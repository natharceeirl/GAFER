import { Module } from '@nestjs/common';
import { ConsultarRegistroAuditoriaUseCase } from './application/consultar-registro-auditoria.usecase';
import { ExportarRegistroAuditoriaUseCase } from './application/exportar-registro-auditoria.usecase';
import { REGISTRO_AUDITORIA_REPOSITORY } from './domain/ports/registro-auditoria.repository';
import { KyselyRegistroAuditoriaRepository } from './infrastructure/kysely-registro-auditoria.repository';
import { RegistroAuditoriaController } from './infrastructure/registro-auditoria.controller';

/**
 * Registro de auditoría completo (GAF-75): consulta y exportación para el Administrador. La escritura de eventos sigue
 * en el AuditoriaService compartido (global); este módulo solo lee.
 */
@Module({
  controllers: [RegistroAuditoriaController],
  providers: [
    ConsultarRegistroAuditoriaUseCase,
    ExportarRegistroAuditoriaUseCase,
    { provide: REGISTRO_AUDITORIA_REPOSITORY, useClass: KyselyRegistroAuditoriaRepository },
  ],
})
export class RegistroAuditoriaModule {}
