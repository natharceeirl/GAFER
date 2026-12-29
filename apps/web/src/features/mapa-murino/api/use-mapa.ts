import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { RegistrarVisitaMapa } from '@gafer/contracts';
import type { Punto } from '../model/aura';
import type { DatosPlano, ImagenPlanoVista, PlanoVista } from '../model/mapa-mapper';
import {
  crearPlano,
  listarPlanos,
  listarVisitasPlano,
  obtenerMapaVisita,
  obtenerSedeInicial,
  registrarVisitaMapa,
  subirImagenPlano,
  ubicarEstacionEnImagen,
} from './mapa-api';

export const mapaKeys = {
  todos: ['mapa-murino'] as const,
  sedeInicial: ['mapa-murino', 'sede-inicial'] as const,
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

/** Sede con que se abre el mapa si nadie eligió una. No se vuelve a leer con la pantalla abierta: el mapa no debe cambiar solo de sede. */
export function useSedeInicial(habilitado: boolean) {
  return useQuery({ queryKey: mapaKeys.sedeInicial, queryFn: obtenerSedeInicial, enabled: habilitado, staleTime: Infinity, retry: false });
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

/** Guarda la imagen como vigente en los planos en caché y vuelve a leer los mapas del plano (su imagen puede cambiar). */
function aplicarImagen(queryClient: QueryClient, proyectoId: string, planoId: string, imagen: ImagenPlanoVista) {
  queryClient.setQueryData<PlanoVista[]>(mapaKeys.planos(proyectoId), (planos) => planos?.map((p) => (p.id === planoId ? { ...p, imagen } : p)));
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: mapaKeys.planos(proyectoId) }),
    queryClient.invalidateQueries({ queryKey: ['mapa-murino', 'mapa', planoId] }),
  ]);
}

/** Sube (o reemplaza) la imagen de fondo del plano; el error trae un mensaje listo para mostrar (GAF-101). */
export function useSubirImagenPlano() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ planoId, archivo }: { proyectoId: string; planoId: string; archivo: File }) => subirImagenPlano(planoId, archivo),
    onSuccess: (imagen, { proyectoId, planoId }) => aplicarImagen(queryClient, proyectoId, planoId, imagen),
  });
}

/** Ubica o mueve una estación sobre la imagen vigente del plano (posición relativa, 0 a 1). */
export function useUbicarEstacionEnImagen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ planoId, estacionId, posicion }: { proyectoId: string; planoId: string; estacionId: string; posicion: Punto }) =>
      ubicarEstacionEnImagen(planoId, estacionId, posicion),
    // La estación queda en su nuevo lugar mientras se guarda; una lectura en curso no la devuelve al anterior.
    onMutate: async ({ proyectoId, planoId, estacionId, posicion }) => {
      await queryClient.cancelQueries({ queryKey: mapaKeys.planos(proyectoId) });
      queryClient.setQueryData<PlanoVista[]>(mapaKeys.planos(proyectoId), (planos) =>
        planos?.map((p) =>
          p.id === planoId && p.imagen
            ? {
                ...p,
                imagen: {
                  ...p.imagen,
                  ubicaciones: { ...p.imagen.ubicaciones, [estacionId]: posicion },
                  heredadas: p.imagen.heredadas.filter((id) => id !== estacionId),
                },
              }
            : p,
        ),
      );
    },
    onSuccess: (imagen, { proyectoId, planoId }) => aplicarImagen(queryClient, proyectoId, planoId, imagen),
    // Si no se guardó, se vuelve a leer el plano para mostrar dónde quedó de verdad.
    onError: (_error, { proyectoId }) => queryClient.invalidateQueries({ queryKey: mapaKeys.planos(proyectoId) }),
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
