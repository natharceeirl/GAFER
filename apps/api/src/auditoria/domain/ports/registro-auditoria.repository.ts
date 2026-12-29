import type { EventoAuditoriaListado, ExportacionAuditoriaFiltros } from '@gafer/contracts';
import type { ReferenciaEntidad } from '../nombre-entidad';

export const REGISTRO_AUDITORIA_REPOSITORY = Symbol('REGISTRO_AUDITORIA_REPOSITORY');

/** Filtros del registro (los mismos para consultar y exportar), sin paginación. */
export type FiltrosRegistroAuditoria = ExportacionAuditoriaFiltros;

/** Lectura del registro de auditoría. Solo lee: los eventos no se modifican ni se borran (migración 017). */
export interface RegistroAuditoriaRepository {
  /** Página de eventos que cumplen los filtros, del más reciente al más antiguo, y el total. */
  buscar(
    filtros: FiltrosRegistroAuditoria,
    pagina: { limit: number; offset: number },
  ): Promise<{ total: number; items: EventoAuditoriaListado[] }>;
  /** Nombres actuales de esas entidades, por `claveReferencia`; las que ya no existen no aparecen. Una consulta por tipo. */
  nombresDe(referencias: ReferenciaEntidad[]): Promise<Map<string, string>>;
  contar(filtros: FiltrosRegistroAuditoria): Promise<number>;
  /** Hasta `limite` eventos que cumplen los filtros, del más reciente al más antiguo. */
  listar(filtros: FiltrosRegistroAuditoria, limite: number): Promise<EventoAuditoriaListado[]>;
}
