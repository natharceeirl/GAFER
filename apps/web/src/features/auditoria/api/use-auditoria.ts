import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { consultarAuditoria, exportarAuditoria, type FiltrosAuditoria } from './auditoria-api';

export const auditoriaKeys = {
  todos: ['auditoria'] as const,
  pagina: (filtros: FiltrosAuditoria, offset: number) => ['auditoria', 'pagina', filtros, offset] as const,
};

/** Página del registro; al cambiar de página se mantiene la anterior a la vista mientras llega la nueva. */
export function useRegistroAuditoria(filtros: FiltrosAuditoria, offset: number) {
  return useQuery({
    queryKey: auditoriaKeys.pagina(filtros, offset),
    queryFn: () => consultarAuditoria(filtros, offset),
    placeholderData: keepPreviousData,
  });
}

export function useExportarAuditoria() {
  return useMutation({ mutationFn: (filtros: FiltrosAuditoria) => exportarAuditoria(filtros) });
}
