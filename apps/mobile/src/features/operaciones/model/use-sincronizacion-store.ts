import { create } from 'zustand';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MobileApiClient, obtenerBaseUrl } from '../../../shared/api/api-client';
import { obtenerFilesystem } from '../../../shared/storage/filesystem';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { PlanosLocalesRepository } from './planos-locales.repository';
import { CatalogosTextoCacheRepository, refrescarCatalogosTexto, type ClienteCatalogosTexto } from './catalogos-texto';
import {
  sincronizarPendientes,
  type DepsSincronizador,
  type ResultadoSincronizacionServicio,
} from './sincronizador';
import { useBorradorStore } from './use-borrador-store';
import { log } from '../../../shared/log';

interface EstadoSincronizacion {
  sincronizando: boolean;
  ultimaPasada: string | null;
  resultados: Record<string, ResultadoSincronizacionServicio>;
  /** Planos creados en el teléfono sin terminar de subir, y planos rechazados por el servidor. */
  planosPendientes: number;
  planosConError: number;
  /** Relee de SQLite cuántos planos siguen pendientes o con error. */
  refrescarPlanos: () => Promise<void>;
  /** Una pasada a la vez: si ya hay una en curso, esta no hace nada. */
  sincronizarAhora: (opciones: { token: string; usuarioId?: string; deps?: Partial<DepsSincronizador>; catalogosRepo?: Pick<CatalogosTextoCacheRepository, 'guardar'> }) => Promise<void>;
}

export const useSincronizacionStore = create<EstadoSincronizacion>((set, get) => ({
  sincronizando: false,
  ultimaPasada: null,
  resultados: {},
  planosPendientes: 0,
  planosConError: 0,

  refrescarPlanos: async () => {
    try {
      const { pendientes, errores } = await new PlanosLocalesRepository().contarPendientesYErrores();
      set({ planosPendientes: pendientes, planosConError: errores });
    } catch {
      // Sin acceso a SQLite no se puede contar: se conserva lo último sabido.
    }
  },

  sincronizarAhora: async ({ token, usuarioId, deps, catalogosRepo }) => {
    if (get().sincronizando) return;
    set({ sincronizando: true });
    try {
      const outbox = deps?.outbox ?? new OutboxQueue();
      if (!deps?.outbox) await outbox.inicializar();

      const api = deps?.api ?? new MobileApiClient();
      // Catálogos de texto para el Diagnóstico sin conexión: reemplazo completo en cada pasada (no falla nunca).
      await refrescarCatalogosTexto({ api: api as Partial<ClienteCatalogosTexto>, repo: catalogosRepo ?? new CatalogosTextoCacheRepository(), token });

      const resultados = await sincronizarPendientes({
        api,
        outbox,
        archivos: deps?.archivos ?? new ArchivosLocalRepository(),
        envios: deps?.envios ?? new EnviosServicioRepository(),
        planosLocales: deps?.planosLocales ?? new PlanosLocalesRepository(),
        fs: deps?.fs ?? obtenerFilesystem(),
        apiUrl: deps?.apiUrl ?? obtenerBaseUrl(),
        token,
        fetchFn: deps?.fetchFn,
        onInspeccionCerrada: async (servicioId) => {
          await useBorradorStore.getState().marcarBloqueada(servicioId, { usuarioId });
        },
      });

      // Un servicio que no se pudo enviar no debe quedar en silencio: el motivo queda en el log del dispositivo.
      for (const r of resultados) if (r.estado === 'ERROR' && r.error) log.warn(`Servicio ${r.servicioId} sin enviar: ${r.error}`);

      set((estado) => ({
        ultimaPasada: new Date().toISOString(),
        resultados: {
          ...estado.resultados,
          ...Object.fromEntries(resultados.map((r) => [r.servicioId, r])),
        },
      }));
      // Lo que ya se envió deja de estar pendiente en la pantalla.
      const enviados = new Set(['SINCRONIZADO', 'SIN_PENDIENTES', 'CERRADO']);
      if (resultados.length > 0 && resultados.every((r) => enviados.has(r.estado))) {
        useBorradorStore.setState({ colaEnvioPendiente: false });
      }
    } finally {
      await get().refrescarPlanos();
      set({ sincronizando: false });
    }
  },
}));
