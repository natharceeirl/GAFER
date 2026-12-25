import { create } from 'zustand';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MobileApiClient, obtenerBaseUrl } from '../../../shared/api/api-client';
import { obtenerFilesystem } from '../../../shared/storage/filesystem';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { PlanosLocalesRepository } from './planos-locales.repository';
import { CatalogosTextoCacheRepository, refrescarCatalogosTexto, type ClienteCatalogosTexto } from './catalogos-texto';
import {
  ConfiguracionFormularioCacheRepository,
  refrescarConfiguracionFormulario,
  type ClienteConfiguracionFormulario,
} from './configuracion-formulario';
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
  /** Operaciones que el servidor no aceptó y quedaron apartadas (FAILED) en el teléfono, sin borrarse. */
  operacionesFallidas: number;
  /** Relee de SQLite cuántos planos siguen pendientes o con error. */
  refrescarPlanos: () => Promise<void>;
  /** Relee de SQLite cuántas operaciones quedaron apartadas (FAILED). */
  refrescarFallidas: (outbox?: OutboxQueue) => Promise<void>;
  actualizarTrasDescartarBorrador: (servicioId: string) => Promise<void>;
  /** Una pasada a la vez: si ya hay una en curso, esta no hace nada. */
  sincronizarAhora: (opciones: OpcionesPasada) => Promise<void>;
  /**
   * "Reintentar": devuelve a la cola las operaciones apartadas (FAILED) y hace una pasada. Sirve cuando el supervisor
   * resolvió un permiso (403) o los datos rechazados ya se corrigieron. No borra nada.
   */
  reintentarFallidas: (opciones: OpcionesPasada) => Promise<void>;
}

interface OpcionesPasada {
  token: string;
  usuarioId?: string;
  deps?: Partial<DepsSincronizador>;
  catalogosRepo?: Pick<CatalogosTextoCacheRepository, 'guardar'>;
  configuracionRepo?: Pick<ConfiguracionFormularioCacheRepository, 'guardar'>;
}

// Una pasada en curso puede terminar con un resultado de antes del descarte.
const descartadosDurantePasada = new Set<string>();
const estadosDeEnvioIncompleto = new Set<ResultadoSincronizacionServicio['estado']>([
  'ARCHIVOS_PENDIENTES', 'ERROR', 'SIN_PERMISO', 'INSPECCION_CERRADA', 'CIERRE_DENEGADO',
]);

export const useSincronizacionStore = create<EstadoSincronizacion>((set, get) => ({
  sincronizando: false,
  ultimaPasada: null,
  resultados: {},
  planosPendientes: 0,
  planosConError: 0,
  operacionesFallidas: 0,

  refrescarFallidas: async (outbox) => {
    try {
      const cola = outbox ?? new OutboxQueue();
      set({ operacionesFallidas: await cola.contarFallidas() });
    } catch {
      // Sin acceso a SQLite no se puede contar: se conserva lo último sabido.
    }
  },

  actualizarTrasDescartarBorrador: async (servicioId) => {
    try {
      const outbox = new OutboxQueue();
      await outbox.inicializar();
      const pendientes = outbox.obtenerPendientes();
      const cierres = await new EnviosServicioRepository().listarCierresPendientes();
      const rechazadas = await outbox.contarRechazadas(servicioId);
      await get().refrescarFallidas(outbox);
      useBorradorStore.setState({ colaEnvioPendiente: pendientes.length > 0 || cierres.length > 0 });
      if (cierres.includes(servicioId) || pendientes.some((p) => p.operacion.agregadoId === servicioId) || rechazadas > 0) return;

      if (get().sincronizando) descartadosDurantePasada.add(servicioId);
      set((estado) => {
        const resultado = estado.resultados[servicioId];
        if (!resultado || !estadosDeEnvioIncompleto.has(resultado.estado)) return estado;
        const resultados = { ...estado.resultados };
        delete resultados[servicioId];
        return { resultados };
      });
    } catch (error) {
      log.warn('No se pudo actualizar el aviso de envío tras descartar el borrador:', error);
    }
  },

  reintentarFallidas: async (opciones) => {
    if (get().sincronizando) return;
    try {
      const outbox = opciones.deps?.outbox ?? new OutboxQueue();
      if (!opciones.deps?.outbox) await outbox.inicializar();
      await outbox.reintentarFallidas();
      await get().sincronizarAhora({ ...opciones, deps: { ...opciones.deps, outbox } });
    } catch (error) {
      log.warn('No se pudo reintentar el envío de los datos apartados:', error);
    }
  },

  refrescarPlanos: async () => {
    try {
      const { pendientes, errores } = await new PlanosLocalesRepository().contarPendientesYErrores();
      set({ planosPendientes: pendientes, planosConError: errores });
    } catch {
      // Sin acceso a SQLite no se puede contar: se conserva lo último sabido.
    }
  },

  sincronizarAhora: async ({ token, usuarioId, deps, catalogosRepo, configuracionRepo }) => {
    if (get().sincronizando) return;
    descartadosDurantePasada.clear();
    set({ sincronizando: true });
    try {
      const outbox = deps?.outbox ?? new OutboxQueue();
      if (!deps?.outbox) await outbox.inicializar();

      const api = deps?.api ?? new MobileApiClient();
      // Catálogos de texto para el Diagnóstico sin conexión: reemplazo completo en cada pasada (no falla nunca).
      await refrescarCatalogosTexto({ api: api as Partial<ClienteCatalogosTexto>, repo: catalogosRepo ?? new CatalogosTextoCacheRepository(), token });
      // Etiquetas de códigos fijos y campos personalizados del formulario (§4.5, §13): mismo criterio.
      await refrescarConfiguracionFormulario({
        api: api as Partial<ClienteConfiguracionFormulario>,
        repo: configuracionRepo ?? new ConfiguracionFormularioCacheRepository(),
        token,
      });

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
          ...Object.fromEntries(resultados
            .filter((r) => !estadosDeEnvioIncompleto.has(r.estado) || !descartadosDurantePasada.has(r.servicioId))
            .map((r) => [r.servicioId, r])),
        },
      }));
      // Lo que ya se envió deja de estar pendiente en la pantalla.
      const enviados = new Set(['SINCRONIZADO', 'SIN_PENDIENTES', 'CERRADO']);
      if (resultados.length > 0 && resultados.every((r) => enviados.has(r.estado))) {
        useBorradorStore.setState({ colaEnvioPendiente: false });
      }
    } finally {
      await get().refrescarPlanos();
      await get().refrescarFallidas(deps?.outbox);
      set({ sincronizando: false });
    }
  },
}));
