import { Inject, Injectable } from '@nestjs/common';
import type { ConsultaAuditoriaFiltros, PaginaEventosAuditoria } from '@gafer/contracts';
import {
  REGISTRO_AUDITORIA_REPOSITORY,
  RegistroAuditoriaRepository,
} from '../domain/ports/registro-auditoria.repository';
import { claveReferencia, nombreEnEvento, referenciaDe } from '../domain/nombre-entidad';
import { ActorAuditoria, exigirAdministrador, filtrosDefinidos } from './actor-auditoria';

/** Consulta paginada del registro de auditoría, del evento más reciente al más antiguo (GAF-75). */
@Injectable()
export class ConsultarRegistroAuditoriaUseCase {
  constructor(@Inject(REGISTRO_AUDITORIA_REPOSITORY) private readonly repo: RegistroAuditoriaRepository) {}

  async ejecutar(consulta: ConsultaAuditoriaFiltros, actor: ActorAuditoria): Promise<PaginaEventosAuditoria> {
    exigirAdministrador(actor);
    const { limit, offset, ...filtros } = consulta;
    const { total, items } = await this.repo.buscar(filtrosDefinidos(filtros), { limit, offset });
    // Solo se buscan en la base las entidades de la página que el evento no nombra.
    const propios = items.map(nombreEnEvento);
    const faltantes = items.filter((_, i) => propios[i] === null).map(referenciaDe);
    const nombres = faltantes.length ? await this.repo.nombresDe(faltantes) : new Map<string, string>();
    return {
      total,
      limit,
      offset,
      items: items.map((e, i) => ({ ...e, entidadNombre: propios[i] ?? nombres.get(claveReferencia(referenciaDe(e))) ?? null })),
    };
  }
}
