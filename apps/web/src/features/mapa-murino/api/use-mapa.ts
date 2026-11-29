import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RegistrarVisitaMapa } from '@gafer/contracts';
import type { DatosPlano } from '../model/mapa-mapper';
import { crearPlano, listarPlanos, listarVisitasPlano, obtenerMapaVisita, registrarVisitaMapa } from './mapa-api';

export const mapaKeys = {
  todos: ['mapa-murino'] as const,
  planos: (proyectoId: string) => ['mapa-murino', 'planos', proyectoId] as const,
  visitas: (planoId: string) => ['mapa-murino', 'visitas', planoId] as const,
  mapa: (planoId: string, visitaId: string) => ['mapa-murino', 'mapa', planoId, visitaId] as const,
};

/** Planos del proyecto; sin proyecto no consulta. */
export function usePlanos(proyectoId: string | null) {
  return useQuery({
    queryKey: mapaKeys.planos(proyectoId ?? ''),
    queryFn: () => listarPlanos(proyectoId as string),
    enabled: proyectoId !== null,
  });
}

export function useCrearPlano() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ proyectoId, datos }: { proyectoId: string; datos: DatosPlano }) => crearPlano(proyectoId, datos),
    onSuccess: (_plano, { proyectoId }) => queryClient.invalidateQueries({ queryKey: mapaKeys.planos(proyectoId) }),
  });
}

/** Visitas con registro en el plano, de la más antigua a la más reciente. */
export function useVisitasPlano(planoId: string | null) {
  return useQuery({
    queryKey: mapaKeys.visitas(planoId ?? ''),
    queryFn: () => listarVisitasPlano(planoId as string),
    enabled: planoId !== null,
  });
}

/** El mapa del plano tal como quedó al cierre de la visita: una visita pasada no cambia. */
export function useMapaVisita(planoId: string | null, visitaId: string | null) {
  return useQuery({
    queryKey: mapaKeys.mapa(planoId ?? '', visitaId ?? ''),
    queryFn: () => obtenerMapaVisita(planoId as string, visitaId as string),
    enabled: planoId !== null && visitaId !== null,
  });
}

export function useRegistrarVisitaMapa() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ planoId, visitaId, registro }: { planoId: string; visitaId: string; registro: RegistrarVisitaMapa }) =>
      registrarVisitaMapa(planoId, visitaId, registro),
    onSuccess: (mapa, { planoId, visitaId }) => {
      queryClient.setQueryData(mapaKeys.mapa(planoId, visitaId), mapa);
      return queryClient.invalidateQueries({ queryKey: mapaKeys.visitas(planoId) });
    },
  });
}
