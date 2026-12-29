import { create } from 'zustand';
import { OutboxQueue } from '../../../shared/db/outbox';
import { obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { useAuthStore } from '../../auth/model/use-auth-store';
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
import { BorradorRepository } from './borrador-repository';
import { log } from '../../../shared/log';
import { reclamarPendientesSinTecnico } from './pendientes-sin-tecnico';
import { traducirRechazo } from '../../../shared/api/mensajes-rechazo';
import { limpiarArchivosLocales } from './limpieza-archivos-locales';

interface EstadoSincronizacion {
  sincronizando: boolean;
  ultimaPasada: string | null;
  /** En la última pasada el servidor no respondió nada: no hay hora de envío que mostrar. */
  sinConexion: boolean;
  resultados: Record<string, ResultadoSincronizacionServicio>;
  /** Planos creados en el teléfono sin terminar de subir, y planos rechazados por el servidor. */
  planosPendientes: number;
  planosConError: number;
  /** Operaciones que el servidor no aceptó y quedaron apartadas (FAILED) en el teléfono, sin borrarse. */
  operacionesFallidas: number;
  rechazos: AvisoRechazoServicio[];
  /** Relee de SQLite cuántos planos siguen pendientes o con error. */
  refrescarPlanos: () => Promise<void>;
  /** Relee de SQLite cuántas operaciones quedaron apartadas (FAILED). */
  refrescarFallidas: () => Promise<void>;
  actualizarTrasDescartarBorrador: (servicioId: string) => Promise<void>;
  /** Una pasada a la vez: si ya hay una en curso, esta no hace nada. */
  sincronizarAhora: (opciones: OpcionesPasada) => Promise<void>;
  /**
   * "Reintentar": devuelve a la cola las operaciones apartadas (FAILED) y hace una pasada. Sirve cuando el supervisor
   * resolvió un permiso (403) o los datos rechazados ya se corrigieron. No borra nada.
   */
  reintentarFallidas: (opciones: OpcionesPasada, servicioId?: string) => Promise<void>;
  descartarRechazo: (servicioId: string, usuarioId: string) => Promise<void>;
}

interface AvisoRechazoServicio {
  servicioId: string;
  motivos: string[];
  cierreRechazado: boolean;
}

interface OpcionesPasada {
  token: string;
  usuarioId?: string;
  deps?: Partial<DepsSincronizador>;
  catalogosRepo?: Pick<CatalogosTextoCacheRepository, 'guardar'>;
  configuracionRepo?: Pick<ConfiguracionFormularioCacheRepository, 'guardar'>;
  reintento?: { servicioId?: string };
}

// Una pasada en curso puede terminar con un resultado de antes del descarte.
const descartadosDurantePasada = new Set<string>();
const estadosDeEnvioIncompleto = new Set<ResultadoSincronizacionServicio['estado']>([
  'ARCHIVOS_PENDIENTES', 'ERROR', 'SIN_PERMISO', 'INSPECCION_CERRADA', 'CIERRE_DENEGADO', 'DATOS_RECHAZADOS',
]);

const estadoInicial = {
  sincronizando: false,
  ultimaPasada: null,
  sinConexion: false,
  resultados: {},
  planosPendientes: 0,
  planosConError: 0,
  operacionesFallidas: 0,
  rechazos: [],
};

let sesion = useAuthStore.getState();
let revisionSesion = 0;
let revisionRechazos = 0;
const usuarioActual = () => useAuthStore.getState().usuario?.id;

async function leerRechazos(outbox: OutboxQueue, envios: EnviosServicioRepository) {
  const operaciones = await outbox.listarRechazos();
  const cierres = await envios.listarCierresRechazados();
  const avisos = new Map<string, AvisoRechazoServicio>();
  for (const [rechazos, cierreRechazado] of [[operaciones, false], [cierres, true]] as const) {
    for (const { servicioId, motivo } of rechazos) {
      const aviso: AvisoRechazoServicio = avisos.get(servicioId) ?? { servicioId, motivos: [], cierreRechazado: false };
      // D1: también los motivos guardados antes de esta versión se muestran con la acción a seguir.
      const texto = traducirRechazo({ mensaje: motivo });
      if (!aviso.motivos.includes(texto)) aviso.motivos.push(texto);
      aviso.cierreRechazado ||= cierreRechazado;
      avisos.set(servicioId, aviso);
    }
  }
  return { operacionesFallidas: await outbox.contarFallidas(), rechazos: [...avisos.values()] };
}

export const useSincronizacionStore = create<EstadoSincronizacion>((set, get) => ({
  ...estadoInicial,

  refrescarFallidas: async () => {
    const revision = revisionSesion;
    const lectura = ++revisionRechazos;
    const usuarioId = usuarioActual();
    if (!usuarioId) return;
    try {
      const estado = await leerRechazos(new OutboxQueue(undefined, usuarioId), new EnviosServicioRepository(undefined, usuarioId));
      if (revision === revisionSesion && lectura === revisionRechazos) set(estado);
    } catch {
      // Sin acceso a SQLite no se puede contar: se conserva lo último sabido.
    }
  },

  actualizarTrasDescartarBorrador: async (servicioId) => {
    const revision = revisionSesion;
    const usuarioId = usuarioActual();
    if (!usuarioId) return;
    try {
      const outbox = new OutboxQueue(undefined, usuarioId);
      await outbox.inicializar();
      const pendientes = outbox.obtenerPendientes();
      const cierres = await new EnviosServicioRepository(undefined, usuarioId).listarCierresPendientes();
      const rechazadas = await outbox.contarRechazadas(servicioId);
      if (revision !== revisionSesion) return;
      await get().refrescarFallidas();
      if (revision !== revisionSesion) return;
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

  reintentarFallidas: (opciones, servicioId) => get().sincronizarAhora({ ...opciones, reintento: { servicioId } }),

  descartarRechazo: async (servicioId, usuarioId) => {
    if (usuarioActual() !== usuarioId || get().sincronizando) return;
    const revision = revisionSesion;
    set({ sincronizando: true });
    try {
      await obtenerBaseDeDatos().withExclusiveTransactionAsync(async (tx) => {
        await new OutboxQueue(tx, usuarioId).descartarRechazos(servicioId);
        await new EnviosServicioRepository(tx, usuarioId).descartarCierreRechazado(servicioId);
      });
      if (revision !== revisionSesion) return;
      set(({ resultados }) => {
        const copia = { ...resultados };
        if (estadosDeEnvioIncompleto.has(copia[servicioId]?.estado)) delete copia[servicioId];
        return { resultados: copia };
      });
      await get().actualizarTrasDescartarBorrador(servicioId);
    } finally {
      if (revision === revisionSesion) set({ sincronizando: false });
    }
  },

  refrescarPlanos: async () => {
    const revision = revisionSesion;
    const usuarioId = usuarioActual();
    if (!usuarioId) return;
    try {
      const { pendientes, errores } = await new PlanosLocalesRepository(usuarioId).contarPendientesYErrores();
      if (revision === revisionSesion) set({ planosPendientes: pendientes, planosConError: errores });
    } catch {
      // Sin acceso a SQLite no se puede contar: se conserva lo último sabido.
    }
  },

  sincronizarAhora: async ({ token, usuarioId = usuarioActual(), deps, catalogosRepo, configuracionRepo, reintento }) => {
    const auth = useAuthStore.getState();
    if (get().sincronizando || (!deps && (!usuarioId || auth.usuario?.id !== usuarioId || auth.token !== token))) return;
    const revision = revisionSesion;
    const sesionVigente = () => revision === revisionSesion;
    let outbox: OutboxQueue | undefined;
    let envios: EnviosServicioRepository | undefined;
    descartadosDurantePasada.clear();
    set({ sincronizando: true });
    try {
      if (usuarioId) {
        // Lo que la actualización de la app dejó sin técnico lo envía quien usa el teléfono: si no, nadie lo enviaría.
        const reclamados = await reclamarPendientesSinTecnico(obtenerBaseDeDatos(), usuarioId)
          .catch(() => ({ envios: 0, archivos: 0 }));
        if (reclamados.envios + reclamados.archivos > 0) {
          log.warn(`Pendientes sin técnico asignados a la sesión: ${reclamados.envios} envío(s), ${reclamados.archivos} archivo(s).`);
        }
      }
      outbox = deps?.outbox ?? new OutboxQueue(undefined, usuarioId);
      envios = deps?.envios ?? new EnviosServicioRepository(undefined, usuarioId);
      if (reintento) {
        await outbox.reintentarFallidas(reintento.servicioId, Boolean(reintento.servicioId));
        if (reintento.servicioId) await envios.reintentarCierre(reintento.servicioId);
      } else if (!deps?.outbox) await outbox.inicializar();
      if (!sesionVigente()) return;

      const api = deps?.api ?? new MobileApiClient();
      // Catálogos de texto para el Diagnóstico sin conexión: reemplazo completo en cada pasada (no falla nunca).
      const llegaronCatalogos = await refrescarCatalogosTexto({ api: api as Partial<ClienteCatalogosTexto>, repo: catalogosRepo ?? new CatalogosTextoCacheRepository(), token });
      // Etiquetas de códigos fijos y campos personalizados del formulario (§4.5, §13): mismo criterio.
      const llegoConfiguracion = await refrescarConfiguracionFormulario({
        api: api as Partial<ClienteConfiguracionFormulario>,
        repo: configuracionRepo ?? new ConfiguracionFormularioCacheRepository(),
        token,
      });
      if (!sesionVigente()) return;

      const fs = deps?.fs ?? obtenerFilesystem();
      const resultados = await sincronizarPendientes({
        api,
        outbox,
        archivos: deps?.archivos ?? new ArchivosLocalRepository(),
        envios,
        planosLocales: deps?.planosLocales ?? (usuarioId ? new PlanosLocalesRepository(usuarioId) : undefined),
        fs,
        apiUrl: deps?.apiUrl ?? obtenerBaseUrl(),
        token,
        usuarioId,
        sesionVigente,
        fetchFn: deps?.fetchFn,
        onInspeccionCerrada: async (servicioId) => {
          if (sesionVigente()) await useBorradorStore.getState().marcarBloqueada(servicioId, { usuarioId });
          else await new BorradorRepository().marcarBloqueada(servicioId, { usuarioId });
        },
      });
      if (!sesionVigente()) return;

      // Un servicio que no se pudo enviar no debe quedar en silencio: el motivo queda en el log del dispositivo.
      for (const r of resultados) if (r.estado === 'ERROR' && r.error) log.warn(`Servicio ${r.servicioId} sin enviar: ${r.error}`);

      set((estado) => ({
        ultimaPasada: new Date().toISOString(),
        sinConexion: 'obtenerCatalogosTexto' in api && !llegaronCatalogos && !llegoConfiguracion
          && resultados.every((r) => r.estado === 'ERROR' || r.estado === 'SIN_PENDIENTES'),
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
      if (usuarioId && sesionVigente()) {
        await limpiarArchivosLocales(usuarioId, { fs }).catch(error => log.warn('No se pudo completar la limpieza local:', error));
      }
    } finally {
      try {
        if (sesionVigente() && outbox && envios) {
          const lectura = ++revisionRechazos;
          const [estado] = await Promise.all([leerRechazos(outbox, envios), get().refrescarPlanos()]);
          if (sesionVigente() && lectura === revisionRechazos) set(estado);
        }
      } catch (error) {
        log.warn('No se pudieron actualizar los rechazos del envío:', error);
      } finally {
        if (sesionVigente()) set({ sincronizando: false });
      }
    }
  },
}));

useAuthStore.subscribe(() => {
  const actual = useAuthStore.getState();
  if (sesion.usuario?.id === actual.usuario?.id && sesion.token === actual.token) return;
  sesion = actual;
  revisionSesion++;
  descartadosDurantePasada.clear();
  useSincronizacionStore.setState(estadoInicial);
});
