import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { actualizarCumplimientoRecomendacion, obtenerRecomendacionesCliente, type CambioCumplimiento } from './recomendaciones-api';

const recomendacionesKey = (clienteId: string) => ['expediente', clienteId, 'recomendaciones'] as const;

export function useRecomendacionesCliente(clienteId: string) {
  return useQuery({
    queryKey: recomendacionesKey(clienteId),
    queryFn: () => obtenerRecomendacionesCliente(clienteId),
  });
}

export function useActualizarCumplimientoRecomendacion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ clienteId, cambio }: { clienteId: string; cambio: CambioCumplimiento }) =>
      actualizarCumplimientoRecomendacion(clienteId, cambio),
    onSuccess: (_, { clienteId }) => queryClient.invalidateQueries({ queryKey: recomendacionesKey(clienteId) }),
  });
}
