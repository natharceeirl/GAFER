import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clientesKeys } from './use-clientes';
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
    // La marca se guarda en la ficha del cliente: también se vuelve a leer, para no editarla con datos anteriores.
    onSuccess: (_, { clienteId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: recomendacionesKey(clienteId) }),
        queryClient.invalidateQueries({ queryKey: clientesKeys.detalle(clienteId) }),
      ]),
  });
}
