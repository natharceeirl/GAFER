import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { VisitaActualizacion, VisitaRegistro } from '@gafer/contracts';
import { actualizarVisita, cancelarVisita, listarTecnicosProgramables, listarVisitasDelDia, programarVisita } from './programacion-api';

export const programacionKeys = {
  visitas: ['programacion', 'dia'] as const,
  delDia: (fecha: string) => ['programacion', 'dia', fecha] as const,
  /** Cuelga de `visitas` para que programar, reprogramar o cancelar también la invalide. */
  delCliente: (clienteId: string, desde: string, hasta: string) => ['programacion', 'dia', 'cliente', clienteId, desde, hasta] as const,
  tecnicos: ['programacion', 'tecnicos'] as const,
};

/** Agenda de una fecha desde el API (GAF-72). */
export function useVisitasDelDia(fecha: string) {
  return useQuery({ queryKey: programacionKeys.delDia(fecha), queryFn: () => listarVisitasDelDia(fecha), enabled: fecha !== '' });
}

/** Técnicos operadores activos que pueden quedar como titulares. */
export function useTecnicosProgramables(activa = true) {
  return useQuery({ queryKey: programacionKeys.tecnicos, queryFn: listarTecnicosProgramables, enabled: activa });
}

/** Toda alta, cambio o cancelación deja obsoletas las agendas ya leídas (la visita puede moverse de fecha). */
function useInvalidarAgendas() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: programacionKeys.visitas });
}

export function useProgramarVisita() {
  const invalidar = useInvalidarAgendas();
  return useMutation({ mutationFn: (registro: VisitaRegistro) => programarVisita(registro), onSuccess: invalidar });
}

export function useActualizarVisita() {
  const invalidar = useInvalidarAgendas();
  return useMutation({
    mutationFn: ({ id, cambios }: { id: string; cambios: VisitaActualizacion }) => actualizarVisita(id, cambios),
    onSuccess: invalidar,
  });
}

export function useCancelarVisita() {
  const invalidar = useInvalidarAgendas();
  return useMutation({ mutationFn: (id: string) => cancelarVisita(id), onSuccess: invalidar });
}
