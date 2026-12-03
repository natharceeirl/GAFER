import { Inject, Injectable } from '@nestjs/common';
import type { ConsultaAuditoriaFiltros, PaginaEventosAuditoria } from '@gafer/contracts';
import {
  REGISTRO_AUDITORIA_REPOSITORY,
  RegistroAuditoriaRepository,
} from '../domain/ports/registro-auditoria.repository';
import { ActorAuditoria, exigirAdministrador, filtrosDefinidos } from './actor-auditoria';

/** Consulta paginada del registro de auditoría, del evento más reciente al más antiguo (GAF-75). */
@Injectable()
export class ConsultarRegistroAuditoriaUseCase {
  constructor(@Inject(REGISTRO_AUDITORIA_REPOSITORY) private readonly repo: RegistroAuditoriaRepository) {}

  async ejecutar(consulta: ConsultaAuditoriaFiltros, actor: ActorAuditoria): Promise<PaginaEventosAuditoria> {
    exigirAdministrador(actor);
    const { limit, offset, ...filtros } = consulta;
    const { total, items } = await this.repo.buscar(filtrosDefinidos(filtros), { limit, offset });
    return { total, limit, offset, items };
  }
}
