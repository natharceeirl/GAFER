import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { mapaKeys, useCrearPlano, useMapaVisita, usePlanos, useRegistrarVisitaMapa, useVisitasPlano } from './use-mapa';
import { useSesion } from '../../../shared/api/sesion';
import { ErrorApi } from '../../../shared/api/errores';
import {
  json,
  llamadasApi,
  mapaVisitaApi,
  PLANO_ID,
  planoApi,
  PROYECTO_ID,
  simularApiMapa,
  VISITA_1,
  VISITA_2,
  visitaApi,
} from '../pruebas/api-mapa-simulada';

const fetchMock = vi.fn();

let cliente: QueryClient;
const envoltorio = ({ children }: { children: ReactNode }) => <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;

describe('hooks del mapa murino', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
    useSesion.setState({ token: 'jwt', usuario: null });
    cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('usePlanos lista los planos del proyecto', async () => {
    simularApiMapa(fetchMock);
    const { result } = renderHook(() => usePlanos(PROYECTO_ID), { wrapper: envoltorio });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(String(fetchMock.mock.calls[0][0])).toMatch(new RegExp(`/api/mapa-murino/proyectos/${PROYECTO_ID}/planos$`));
    expect(result.current.data).toEqual([expect.objectContaining({ id: PLANO_ID, nombre: 'Planta baja' })]);
  });

  it('usePlanos sin proyecto no consulta', () => {
    renderHook(() => usePlanos(null), { wrapper: envoltorio });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('useCrearPlano envía el cuerpo y vuelve a leer los planos', async () => {
    simularApiMapa(fetchMock);
    const planos = renderHook(() => usePlanos(PROYECTO_ID), { wrapper: envoltorio });
    await waitFor(() => expect(planos.result.current.isSuccess).toBe(true));
    const { result } = renderHook(() => useCrearPlano(), { wrapper: envoltorio });

    await act(() =>
      result.current.mutateAsync({ proyectoId: PROYECTO_ID, datos: { nombre: ' Almacén ', puntos: [{ x: 1, y: 1 }], cerrado: false } }),
    );

    const [, init] = llamadasApi(fetchMock, 'POST', '/planos')[0];
    expect(JSON.parse(String(init.body))).toEqual({ nombre: 'Almacén', puntos: [{ x: 1, y: 1 }], cerrado: false });
    expect(llamadasApi(fetchMock, 'GET', '/planos')).toHaveLength(2);
    expect(cliente.getQueryData(mapaKeys.planos(PROYECTO_ID))).toHaveLength(2);
  });

  it('useCrearPlano entrega el mensaje del 409 del servidor', async () => {
    simularApiMapa(fetchMock, { crear: json(409, { statusCode: 409, message: 'El proyecto ya tiene 20 planos' }) });
    const { result } = renderHook(() => useCrearPlano(), { wrapper: envoltorio });
    const error = await result.current.mutateAsync({ proyectoId: PROYECTO_ID, datos: { nombre: 'X', puntos: [], cerrado: false } }).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect((error as ErrorApi).message).toBe('El proyecto ya tiene 20 planos');
  });

  it('useVisitasPlano y useMapaVisita leen las visitas y el mapa de una de ellas', async () => {
    simularApiMapa(fetchMock, {
      visitas: { [PLANO_ID]: [visitaApi({ visitaId: VISITA_2, fecha: '2026-10-15' }), visitaApi()] },
      mapas: { [VISITA_2]: mapaVisitaApi({ visitaId: VISITA_2, fecha: '2026-10-15' }) },
    });
    const visitas = renderHook(() => useVisitasPlano(PLANO_ID), { wrapper: envoltorio });
    await waitFor(() => expect(visitas.result.current.isSuccess).toBe(true));
    expect(visitas.result.current.data?.map((v) => v.id)).toEqual([VISITA_1, VISITA_2]);

    const mapa = renderHook(() => useMapaVisita(PLANO_ID, VISITA_2), { wrapper: envoltorio });
    await waitFor(() => expect(mapa.result.current.isSuccess).toBe(true));
    expect(mapa.result.current.data?.fecha).toBe('2026-10-15');
  });

  it('useMapaVisita sin visita no consulta', () => {
    renderHook(() => useMapaVisita(PLANO_ID, null), { wrapper: envoltorio });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('useRegistrarVisitaMapa envía las estaciones con PUT', async () => {
    simularApiMapa(fetchMock, { planos: [planoApi()], mapas: { [VISITA_1]: mapaVisitaApi() } });
    const { result } = renderHook(() => useRegistrarVisitaMapa(), { wrapper: envoltorio });
    const registro = {
      estaciones: [
        {
          estacionId: 'e1111111-1111-4111-8111-111111111111',
          numero: 1,
          tipoEstacion: 'CEBO_RATICIDA' as const,
          posicion: { x: 1, y: 1 },
          instalada: true,
          reubicada: false,
          inspeccion: null,
        },
      ],
    };
    await act(() => result.current.mutateAsync({ planoId: PLANO_ID, visitaId: VISITA_1, registro }));
    const [, init] = llamadasApi(fetchMock, 'PUT', `/visitas/${VISITA_1}`)[0];
    expect(JSON.parse(String(init.body))).toEqual(registro);
  });
});
