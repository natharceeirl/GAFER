import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EntradaStock } from '@gafer/contracts';
import { fijarUmbral, listarAlertas, listarStock, registrarEntrada } from './inventario-api';

export const inventarioKeys = {
  todo: ['inventario'] as const,
  stock: ['inventario', 'stock'] as const,
  alertas: ['inventario', 'alertas'] as const,
};

/** Stock disponible por insumo (GAF-80). */
export function useStock() {
  return useQuery({ queryKey: inventarioKeys.stock, queryFn: listarStock });
}

/** Stock bajo y consumos sin descontar por la unidad (GAF-79, GAF-78). */
export function useAlertasInventario() {
  return useQuery({ queryKey: inventarioKeys.alertas, queryFn: listarAlertas });
}

/** Una entrada o un umbral cambian el stock y las alertas. */
function useInvalidarInventario() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: inventarioKeys.todo });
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
