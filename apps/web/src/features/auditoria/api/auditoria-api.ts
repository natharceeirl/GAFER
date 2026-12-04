import type { PaginaEventosAuditoria } from '@gafer/contracts';
import { apiFetch, apiFetchBlob } from '../../../shared/api/http-client';

const RUTA = '/auditoria';

/** Filtros del registro tal como los escribe el Administrador; los vacíos no se envían. */
export interface FiltrosAuditoria {
  desde?: string;
  hasta?: string;
  actorUsuario?: string;
  actorRol?: string;
  modulo?: string;
  accion?: string;
  entidad?: string;
  entidadId?: string;
  texto?: string;
}

export const POR_PAGINA = 20;

/** Página del registro de auditoría (GAF-75), del evento más reciente al más antiguo. */
export function consultarAuditoria(filtros: FiltrosAuditoria, offset: number): Promise<PaginaEventosAuditoria> {
  return apiFetch<PaginaEventosAuditoria>(RUTA, { consulta: { ...filtros, limit: POR_PAGINA, offset } });
}

/** CSV con los mismos filtros (máximo 50 000 eventos: con más, el API responde 422 explicando qué hacer). */
export function exportarAuditoria(filtros: FiltrosAuditoria): Promise<Blob> {
  return apiFetchBlob(`${RUTA}/exportar`, { ...filtros });
}
