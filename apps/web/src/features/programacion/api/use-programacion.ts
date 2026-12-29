import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { VisitaActualizacion, VisitaRegistro } from '@gafer/contracts';
import { actualizarVisita, cancelarVisita, listarTecnicosProgramables, listarVisitas, listarVisitasDelDia, programarVisita } from './programacion-api';
import { estadisticasKeys } from '../../estadisticas/api/use-estadisticas';

export const programacionKeys = {
  visitas: ['programacion', 'dia'] as const,
  delDia: (fecha: string) => ['programacion', 'dia', fecha] as const,
  /** Cuelgan de `visitas` para que programar, reprogramar o cancelar también las invalide. */
  delMes: (desde: string, hasta: string) => ['programacion', 'dia', 'mes', desde, hasta] as const,
  delServicio: (servicioId: string, desde: string, hasta: string) => ['programacion', 'dia', 'servicio', servicioId, desde, hasta] as const,
  tecnicos: ['programacion', 'tecnicos'] as const,
};

/** Agenda de una fecha desde el API (GAF-72). */
export function useVisitasDelDia(fecha: string, activa = true) {
  return useQuery({ queryKey: programacionKeys.delDia(fecha), queryFn: () => listarVisitasDelDia(fecha), enabled: activa && fecha !== '' });
}

export function useVisitasDelMes(desde: string, hasta: string, activa: boolean) {
  return useQuery({ queryKey: programacionKeys.delMes(desde, hasta), queryFn: () => listarVisitas({ desde, hasta }), enabled: activa });
}

/** Visitas de un servicio en todo el rango que se va a programar (el API no limita el rango de fechas). */
export function useVisitasDelServicio(servicioId: string, desde: string, hasta: string, activa: boolean) {
  return useQuery({
    queryKey: programacionKeys.delServicio(servicioId, desde, hasta),
    queryFn: () => listarVisitas({ servicioId, desde, hasta }),
    enabled: activa,
  });
}

/** Técnicos operadores activos que pueden quedar como titulares. */
export function useTecnicosProgramables() {
  return useQuery({ queryKey: programacionKeys.tecnicos, queryFn: listarTecnicosProgramables });
}

/** Toda alta, cambio o cancelación deja obsoletas las agendas ya leídas (la visita puede moverse de fecha). */
function useInvalidarAgendas() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: programacionKeys.visitas }),
      queryClient.invalidateQueries({ queryKey: estadisticasKeys.alertas }),
    ]);
}

export function useProgramarVisita() {
  const invalidar = useInvalidarAgendas();
  return useMutation({ mutationFn: (registro: VisitaRegistro) => programarVisita(registro), onSuccess: invalidar });
}

export function useProgramarVisitasPorFrecuencia() {
  const invalidar = useInvalidarAgendas();
  return useMutation({
    retry: false,
    mutationFn: async (registros: VisitaRegistro[]) => {
      const programadas: string[] = [];
      const fallidas: Array<{ fecha: string; error: unknown }> = [];
      for (const registro of registros) {
        try {
          await programarVisita(registro);
          programadas.push(registro.fecha);
        } catch (error) {
          fallidas.push({ fecha: registro.fecha, error });
        }
      }
      return { programadas, fallidas };
    },
    onSuccess: ({ programadas }) => programadas.length ? invalidar() : undefined,
  });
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
