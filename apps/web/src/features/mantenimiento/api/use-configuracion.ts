import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { actualizarConfiguracion, obtenerConfiguracion } from './configuracion-api';

export const configuracionKeys = {
  sistema: ['mantenimiento', 'configuracion'] as const,
};

/** Configuración del sistema compartida por las secciones de mantenimiento. */
export function useConfiguracionSistema(habilitado = true) {
  return useQuery({ queryKey: configuracionKeys.sistema, queryFn: obtenerConfiguracion, enabled: habilitado });
}

/** Solo el Administrador guarda. La respuesta del servidor reemplaza la caché: los documentos ven al director nuevo. */
export function useActualizarConfiguracion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: actualizarConfiguracion,
    onSuccess: (guardada) => queryClient.setQueryData(configuracionKeys.sistema, guardada),
  });
}
