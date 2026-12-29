import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EntradaStock } from '@gafer/contracts';
import { fijarUmbral, listarAlertas, listarEntradas, listarMovimientos, listarStock, registrarEntrada } from './inventario-api';
import { estadisticasKeys } from '../../estadisticas/api/use-estadisticas';

export const inventarioKeys = {
  todo: ['inventario'] as const,
  stock: ['inventario', 'stock'] as const,
  movimientos: ['inventario', 'movimientos'] as const,
  alertas: ['inventario', 'alertas'] as const,
};

/** Stock disponible por insumo (GAF-80). */
export function useStock() {
  return useQuery({ queryKey: inventarioKeys.stock, queryFn: listarStock });
}

export function useMovimientos() {
  return useQuery({ queryKey: inventarioKeys.movimientos, queryFn: listarMovimientos });
}

/** Entradas del insumo elegido en el formulario, para reconocer un lote que ya se registró. */
export function useEntradasDeInsumo(insumoId: string) {
  return useQuery({
    queryKey: [...inventarioKeys.movimientos, 'entradas', insumoId],
    queryFn: () => listarEntradas(insumoId),
    enabled: insumoId !== '',
  });
}

/** Stock bajo y consumos sin descontar por la unidad (GAF-79, GAF-78). */
export function useAlertasInventario() {
  return useQuery({ queryKey: inventarioKeys.alertas, queryFn: listarAlertas });
}

function useInvalidarInventario() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: inventarioKeys.todo }),
      queryClient.invalidateQueries({ queryKey: estadisticasKeys.alertas }),
    ]);
}

export function useRegistrarEntrada() {
  const invalidar = useInvalidarInventario();
  return useMutation({ mutationFn: (entrada: EntradaStock) => registrarEntrada(entrada), onSuccess: invalidar });
}

export function useFijarUmbral() {
  const invalidar = useInvalidarInventario();
  return useMutation({
    mutationFn: ({ insumoId, umbralMinimo }: { insumoId: string; umbralMinimo: number | null }) => fijarUmbral(insumoId, umbralMinimo),
    onSuccess: invalidar,
  });
}
