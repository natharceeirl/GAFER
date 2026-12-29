import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider, type UseMutationResult } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { estadisticasKeys } from './use-estadisticas';
import { useFijarUmbral, useRegistrarEntrada } from '../../inventario/api/use-inventario';
import { useActualizarInsumo, useDesactivarInsumo, useCrearInsumo } from '../../mantenimiento/api/use-insumos';
import { useActivarCliente, useActualizarCliente, useCrearCliente } from '../../cliente-expediente/api/use-clientes';
import { useActualizarServicio, useCrearSede, useCrearServicio } from '../../cliente-expediente/api/use-sedes';
import { useActualizarVisita, useCancelarVisita, useProgramarVisita } from '../../programacion/api/use-programacion';

vi.mock('../../inventario/api/inventario-api', () => ({
  registrarEntrada: vi.fn(async () => ({})),
  fijarUmbral: vi.fn(async () => ({})),
  listarStock: vi.fn(),
  listarMovimientos: vi.fn(),
  listarAlertas: vi.fn(),
}));
vi.mock('../../mantenimiento/api/insumos-api', () => ({
  crearInsumo: vi.fn(async () => ({})),
  actualizarInsumo: vi.fn(async () => ({})),
  cambiarEstadoInsumo: vi.fn(async () => ({})),
  listarInsumos: vi.fn(),
}));
vi.mock('../../cliente-expediente/api/clientes-api', () => ({
  crearCliente: vi.fn(async () => ({ id: 'c1' })),
  actualizarCliente: vi.fn(async () => ({ id: 'c1' })),
  cambiarEstadoCliente: vi.fn(async () => ({})),
  listarClientes: vi.fn(),
  obtenerCliente: vi.fn(),
}));
vi.mock('../../cliente-expediente/api/sedes-api', () => ({
  crearSede: vi.fn(async () => ({})),
  actualizarSede: vi.fn(async () => ({})),
  cambiarEstadoSede: vi.fn(async () => ({})),
  crearServicio: vi.fn(async () => ({})),
  actualizarServicio: vi.fn(async () => ({})),
  cambiarEstadoServicio: vi.fn(async () => ({})),
  cambiarEstadoTrabajo: vi.fn(async () => ({})),
  listarSedesConServicios: vi.fn(),
}));
vi.mock('../../programacion/api/programacion-api', () => ({
  programarVisita: vi.fn(async () => ({})),
  actualizarVisita: vi.fn(async () => ({})),
  cancelarVisita: vi.fn(async () => ({})),
  listarVisitas: vi.fn(),
  listarVisitasDelDia: vi.fn(),
  listarTecnicosProgramables: vi.fn(),
}));

type Mutacion = () => UseMutationResult<unknown, Error, never>;

const casos: Array<[string, Mutacion]> = [
  ['entrada de inventario', useRegistrarEntrada as unknown as Mutacion],
  ['umbral de inventario', useFijarUmbral as unknown as Mutacion],
  ['alta de insumo', useCrearInsumo as unknown as Mutacion],
  ['edición de insumo', useActualizarInsumo as unknown as Mutacion],
  ['estado de insumo', useDesactivarInsumo as unknown as Mutacion],
  ['alta de cliente', useCrearCliente as unknown as Mutacion],
  ['edición de cliente', useActualizarCliente as unknown as Mutacion],
  ['estado de cliente', useActivarCliente as unknown as Mutacion],
  ['alta de sede', useCrearSede as unknown as Mutacion],
  ['alta de servicio', useCrearServicio as unknown as Mutacion],
  ['edición de servicio', useActualizarServicio as unknown as Mutacion],
  ['programación de visita', useProgramarVisita as unknown as Mutacion],
  ['reprogramación de visita', useActualizarVisita as unknown as Mutacion],
  ['cancelación de visita', useCancelarVisita as unknown as Mutacion],
];

describe('alertas del panel (E-3)', () => {
  it.each(casos)('la %s refresca las alertas del panel al guardar', async (_, usarMutacion) => {
    const cliente = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidar = vi.spyOn(cliente, 'invalidateQueries');
    const envoltorio = ({ children }: { children: ReactNode }) => <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => usarMutacion(), { wrapper: envoltorio });

    await act(async () => {
      await result.current.mutateAsync({ id: 'x', datos: {}, cambios: {} } as never);
    });

    await waitFor(() => expect(invalidar).toHaveBeenCalledWith(expect.objectContaining({ queryKey: estadisticasKeys.alertas })));
  });
});
