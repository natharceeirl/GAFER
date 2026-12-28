import type { ReactNode } from 'react';
import type { Alerta } from '@gafer/contracts';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { useSesion } from '../../../shared/api/sesion';
import { useActualizarEquipo, useCambiarEstadoEquipo, useCrearEquipo } from '../../mantenimiento/api/use-equipos';
import { json } from '../pruebas/api-estadisticas-simulada';
import { useAlertas } from './use-estadisticas';

const ID = '22222222-2222-4222-8222-222222222222';
const datos = {
  codigoInterno: 'EQ-012',
  nombre: 'Aspersora',
  tipo: 'ASPERSION' as const,
  marcaModelo: '',
  fechaAdquisicion: '',
  ultimoMantenimiento: '',
  proximoMantenimiento: '2026-12-08',
  observaciones: '',
};

const alerta: Alerta = {
  id: `EQUIPO_MANTENIMIENTO:${ID}`,
  categoria: 'EQUIPO_MANTENIMIENTO',
  severidad: 'MEDIA',
  entidad: { tipo: 'EQUIPO', equipoId: ID, codigoInterno: datos.codigoInterno, nombre: datos.nombre },
  mensaje: 'EQ-012 (Aspersora): el mantenimiento programado vence en 5 días',
  fecha: datos.proximoMantenimiento,
};

afterEach(() => {
  vi.unstubAllGlobals();
  useSesion.setState({ token: null, usuario: null });
});

it('refresca las alertas al registrar, reprogramar y cambiar el estado de un equipo', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  useSesion.setState({ token: 'jwt', usuario: null });

  let alertas: Alerta[] = [];
  const fechaReprogramada = '2026-12-15';
  const actualizada = { ...alerta, fecha: fechaReprogramada, mensaje: 'EQ-012 (Aspersora): el mantenimiento programado vence en 12 días' };
  vi.stubGlobal('fetch', vi.fn(async (entrada: RequestInfo | URL) => {
    const url = new URL(String(entrada));
    if (url.pathname.endsWith('/estadisticas/alertas')) return json(200, { hoy: '2026-12-03', anticipacionCertificadoPorDefecto: 30, alertas });
    if (url.pathname.endsWith('/mantenimiento/equipos')) {
      alertas = [alerta];
      return json(201, { id: ID });
    }
    if (url.pathname.endsWith(`/mantenimiento/equipos/${ID}`)) {
      alertas = [actualizada];
      return json(200, { id: ID });
    }
    if (url.pathname.endsWith(`/mantenimiento/equipos/${ID}/estado`)) {
      alertas = [];
      return json(200, { id: ID });
    }
    return json(404, { message: 'Ruta no simulada' });
  }));

  const mutaciones = renderHook(() => ({ crear: useCrearEquipo(), actualizar: useActualizarEquipo(), cambiarEstado: useCambiarEstadoEquipo() }), { wrapper });
  const panel = renderHook(useAlertas, { wrapper });
  await waitFor(() => expect(panel.result.current.data?.alertas).toEqual([]));

  await act(() => mutaciones.result.current.crear.mutateAsync(datos));
  await waitFor(() => expect(panel.result.current.data?.alertas).toEqual([alerta]));

  panel.unmount();
  await act(() => mutaciones.result.current.actualizar.mutateAsync({ id: ID, datos: { ...datos, proximoMantenimiento: fechaReprogramada } }));

  const regresoAlPanel = renderHook(useAlertas, { wrapper });
  await waitFor(() => expect(regresoAlPanel.result.current.data?.alertas).toEqual([actualizada]));

  await act(() => mutaciones.result.current.cambiarEstado.mutateAsync({ id: ID, estadoOperativo: 'MANTENIMIENTO' }));
  await waitFor(() => expect(regresoAlPanel.result.current.data?.alertas).toEqual([]));
});
