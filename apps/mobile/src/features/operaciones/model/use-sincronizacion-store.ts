import { create } from 'zustand';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MobileApiClient, obtenerBaseUrl } from '../../../shared/api/api-client';
import { obtenerFilesystem } from '../../../shared/storage/filesystem';
import { ArchivosLocalRepository } from './archivos-local.repository';
import {
  sincronizarPendientes,
  type DepsSincronizador,
  type ResultadoSincronizacionServicio,
} from './sincronizador';
import { useBorradorStore } from './use-borrador-store';

interface EstadoSincronizacion {
  sincronizando: boolean;
  ultimaPasada: string | null;
  resultados: Record<string, ResultadoSincronizacionServicio>;
  /** Una pasada a la vez: si ya hay una en curso, esta no hace nada. */
  sincronizarAhora: (opciones: { token: string; usuarioId?: string; deps?: Partial<DepsSincronizador> }) => Promise<void>;
}

export const useSincronizacionStore = create<EstadoSincronizacion>((set, get) => ({
  sincronizando: false,
  ultimaPasada: null,
  resultados: {},

  sincronizarAhora: async ({ token, usuarioId, deps }) => {
    if (get().sincronizando) return;
    set({ sincronizando: true });
    try {
      const outbox = deps?.outbox ?? new OutboxQueue();
      if (!deps?.outbox) await outbox.inicializar();

      const resultados = await sincronizarPendientes({
        api: deps?.api ?? new MobileApiClient(),
        outbox,
        archivos: deps?.archivos ?? new ArchivosLocalRepository(),
        fs: deps?.fs ?? obtenerFilesystem(),
        apiUrl: deps?.apiUrl ?? obtenerBaseUrl(),
        token,
        fetchFn: deps?.fetchFn,
        onInspeccionCerrada: async (servicioId) => {
          await useBorradorStore.getState().marcarBloqueada(servicioId, { usuarioId });
        },
      });

      set((estado) => ({
        ultimaPasada: new Date().toISOString(),
        resultados: {
          ...estado.resultados,
          ...Object.fromEntries(resultados.map((r) => [r.servicioId, r])),
        },
      }));
      // Lo que ya se envió deja de estar pendiente en la pantalla.
      if (resultados.length > 0 && resultados.every((r) => r.estado === 'SINCRONIZADO' || r.estado === 'SIN_PENDIENTES')) {
        useBorradorStore.setState({ colaEnvioPendiente: false });
      }
    } finally {
      set({ sincronizando: false });
    }
  },
}));
