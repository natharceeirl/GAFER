import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Proveedor, ProveedorActualizacion } from '@gafer/contracts';
import { actualizarProveedor, crearProveedor, listarProveedores } from './proveedores-api';
import { insumosKeys } from './use-insumos';

export const proveedoresKeys = {
  todos: ['mantenimiento', 'proveedores'] as const,
};

/** Catálogo de proveedores, activos e inactivos; mismas reglas de acceso que los insumos. */
export function useProveedores(habilitado = true) {
  return useQuery({ queryKey: proveedoresKeys.todos, queryFn: listarProveedores, enabled: habilitado });
}

export function useCrearProveedor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: crearProveedor,
    // El nuevo se ofrece de inmediato, sin esperar a que se vuelva a leer la lista.
    onSuccess: (nuevo) => {
      queryClient.setQueryData<Proveedor[]>(proveedoresKeys.todos, (lista) => lista && [...lista, nuevo]);
      void queryClient.invalidateQueries({ queryKey: proveedoresKeys.todos, refetchType: 'all' });
    },
  });
}

export function useActualizarProveedor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cambios }: { id: string; cambios: ProveedorActualizacion }) => actualizarProveedor(id, cambios),
    // Al renombrarlo, el servidor también cambia el proveedor habitual de los insumos.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: proveedoresKeys.todos, refetchType: 'all' }),
        queryClient.invalidateQueries({ queryKey: insumosKeys.todos, refetchType: 'all' }),
      ]),
  });
}
