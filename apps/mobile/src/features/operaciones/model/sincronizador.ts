import type { CerrarInspeccion, EstadoMapaSync } from '@gafer/contracts';
import { CODIGO_DEMASIADO_GRANDE, CODIGO_RECHAZO_VALIDACION, CODIGO_SIN_PERMISO, PermisoDenegadoError, type OutboxQueue } from '../../../shared/db/outbox';
import { traducirRechazo } from '../../../shared/api/mensajes-rechazo';
import type { FilesystemPort } from '../../../shared/storage/filesystem';
import { ApiError, MENSAJE_SESION_VENCIDA, SesionVencidaError } from '../../../shared/api/api-client';
import type { ArchivosLocalRepository } from './archivos-local.repository';
import { subirArchivosPendientes, type ClienteSubidaArchivos } from './archivos-uploader';
import type { EnviosServicioRepository } from './envios-servicio.repository';
import { AVISO_INSUMOS_NO_REGISTRADOS } from './formulario-campo';
import type { PlanosLocalesRepository } from './planos-locales.repository';
import { sincronizarPlanosLocales, type ClientePlanos } from './planos-sync';
import { log } from '../../../shared/log';

/** Lo que el sincronizador necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClienteSincronizacion extends ClienteSubidaArchivos {
  asegurarInspeccion(
    servicioId: string,
    token?: string,
    visitaId?: string | null,
  ): Promise<{ id: string; estado: string }>;
  /** Cierra la inspección; resuelve también cuando ya estaba cerrada (409). */
  cerrarInspeccion?(
    inspeccionId: string,
    token?: string,
    datos?: CerrarInspeccion | null,
  ): Promise<{ estado: string; yaEstabaCerrada: boolean }>;
}

export type EstadoSincronizacionServicio =
  | 'SINCRONIZADO'
  | 'SIN_PENDIENTES'
  | 'ARCHIVOS_PENDIENTES'
  /** Otro técnico (o la oficina) cerró la inspección antes de que llegaran estos datos: el borrador se bloquea. */
  | 'INSPECCION_CERRADA'
  /** Todo llegó y la inspección quedó cerrada en el servidor (su informe pasó a revisión). */
  | 'CERRADO'
  /** El servidor no deja cerrar: el técnico no participa en la inspección (403). Nada se borra. */
  | 'CIERRE_DENEGADO'
  /** El token venció (401): se reintenta al volver a iniciar sesión. Nada se borra. */
  | 'SESION_VENCIDA'
  /**
   * El servidor no deja a este técnico enviar el servicio (403: la visita está asignada a otro). Los datos quedan
   * guardados como FAILED y no se reintentan solos: se reenvían con "Reintentar" cuando el supervisor lo resuelva.
   */
  | 'SIN_PERMISO'
  | 'DATOS_RECHAZADOS'
  | 'ERROR';

export interface ResultadoSincronizacionServicio {
  servicioId: string;
  estado: EstadoSincronizacionServicio;
  inspeccionId?: string;
  /** Cómo quedó el Mapa Murino de la visita (lo informa el servidor con cada lote). */
  mapa?: EstadoMapaSync;
  archivosSubidos?: number;
  archivosFallidos?: { fileId: string; error: string }[];
  conflictos?: number;
  error?: string;
  /** Algo que el técnico debe saber aunque el envío terminó bien (por ejemplo, insumos no registrados). */
  aviso?: string;
}

export interface DepsSincronizador {
  api: ClienteSincronizacion;
  outbox: OutboxQueue;
  archivos: ArchivosLocalRepository;
  /** Visita, inspección y cierre pendiente de cada servicio. Sin él no se cierra nada en el servidor. */
  envios?: EnviosServicioRepository;
  fs: FilesystemPort;
  apiUrl: string;
  token?: string;
  usuarioId?: string;
  sesionVigente?: () => boolean;
  fetchFn?: typeof fetch;
  /**
   * Planos creados en el teléfono. Se suben ANTES de enviar las inspecciones para que el `planoId` de las estaciones
   * exista en el servidor; `api` debe cumplir también `ClientePlanos` (MobileApiClient lo hace).
   */
  planosLocales?: PlanosLocalesRepository;
  /** El servidor informó que la inspección ya está cerrada: el teléfono debe bloquear el borrador. */
  onInspeccionCerrada?: (servicioId: string) => void | Promise<void>;
}

export const MENSAJE_PLANO_PENDIENTE =
  'Un plano usado en este servicio aún no se sube al servidor; se enviará cuando haya señal.';

export const MENSAJE_CIERRE_DENEGADO =
  'Solo un técnico que participa en el servicio puede cerrarlo. Los datos siguen guardados en el teléfono; avise a su supervisor.';

export const MENSAJE_SIN_PERMISO =
  'Los datos siguen guardados en el teléfono. Avise a su supervisor y, cuando lo resuelva, toque "Reintentar".';

/** Mensaje visible del 403: qué pasó y qué hacer (D1), sin perder datos. */
export function mensajeSinPermiso(motivo: string): string {
  return traducirRechazo({ mensaje: motivo });
}

export const MENSAJE_DATOS_RECHAZADOS = 'Hay datos rechazados por el servidor. Revise y use Reintentar.';

export const MENSAJE_DEMASIADO_GRANDE =
  'Un registro supera el tamaño máximo que acepta el servidor (5 MB) y no se pudo enviar. Revise sus fotos o firmas y use Reintentar.';

const MENSAJE_OPERACIONES_RECHAZADAS =
  'El servidor rechazó parte de los datos de este servicio: no se cierra hasta revisarlos. Avise a su supervisor.';

/**
 * Sincroniza un servicio con el servidor, en este orden:
 * 1. resuelve (o crea) la inspección del servidor, ligada a la visita atendida si la hay;
 * 2. sube fotos y firmas a su URL firmada;
 * 3. envía el lote de operaciones (aunque algún archivo no haya subido);
 * 4. si el técnico ya finalizó el servicio, cierra la inspección (su informe pasa a revisión).
 *
 * Primero los datos, las fotos después (decisión C15): el servidor registra la evidencia pendiente hasta que el
 * archivo llegue, así que un archivo que no sube no frena los datos ni las firmas; se reintenta en la próxima pasada.
 * El cierre es lo último: solo se pide cuando no queda nada pendiente ni rechazado del servicio, ni archivos por subir.
 * Todo queda en el teléfono y se reintenta en la próxima pasada; cerrar dos veces es inofensivo (409 = ya cerrada).
 * Un 403 (la visita es de otro técnico) aparta las operaciones como FAILED (SIN_PERMISO): no se reintenta en bucle.
 */
export async function sincronizarServicio(
  servicioId: string,
  deps: DepsSincronizador,
): Promise<ResultadoSincronizacionServicio> {
  // La cola en memoria pudo leerse antes de que el técnico finalizara (otra instancia encoló el formulario, la firma y
  // el cierre en SQLite): se relee para enviar los datos en esta misma pasada, antes del cierre.
  await deps.outbox.inicializar();
  const pendientes = deps.outbox.obtenerPendientes().filter((p) => p.operacion.agregadoId === servicioId);
  const envio = deps.envios ? await deps.envios.obtener(servicioId) : null;
  const cierrePendiente = envio?.cierre === 'PENDIENTE';
  if (pendientes.length === 0 && !cierrePendiente) {
    const conArchivos = deps.usuarioId && (await deps.archivos.listarInspeccionesConArchivosPendientes(deps.usuarioId, servicioId)).length > 0;
    if (!conArchivos) return { servicioId, estado: 'SIN_PENDIENTES' };
  }
  if (pendientes.length === 0 && (await deps.outbox.contarRechazadas(servicioId)) > 0) {
    return { servicioId, estado: 'DATOS_RECHAZADOS', error: MENSAJE_OPERACIONES_RECHAZADAS };
  }

  try {
    let inspeccionId: string;
    if (envio?.inspeccionId) {
      // La inspección ya se resolvió en una pasada anterior: no se vuelve a buscar ni a crear otra.
      inspeccionId = envio.inspeccionId;
    } else {
      let inspeccion: { id: string; estado: string };
      try {
        inspeccion = await deps.api.asegurarInspeccion(servicioId, deps.token, envio?.visitaId ?? null);
      } catch (error) {
        if (!esRechazoPermanente(error)) throw error;
        const motivo = mensaje(error);
        const sinPermiso = error.statusCode === 403;
        await deps.outbox.apartarPendientes(servicioId, motivo, sinPermiso ? CODIGO_SIN_PERMISO : CODIGO_RECHAZO_VALIDACION);
        if (cierrePendiente) await deps.envios?.registrarFalloCierre(servicioId, motivo, true);
        return { servicioId, estado: sinPermiso ? 'SIN_PERMISO' : 'DATOS_RECHAZADOS', error: sinPermiso ? mensajeSinPermiso(motivo) : motivo };
      }
      inspeccionId = inspeccion.id;
      const conId = inspeccionId ? { inspeccionId } : {};
      if (inspeccion.estado === 'CERRADO') {
        if (pendientes.length === 0 && cierrePendiente) {
          // Un cierre anterior llegó al servidor pero no su respuesta: ya está hecho.
          await deps.envios?.marcarCerrado(servicioId);
          return { servicioId, ...conId, estado: 'CERRADO' };
        }
        const motivo = 'El servicio ya está cerrado en el servidor: no admite más cambios.';
        await deps.outbox.rechazarPorInspeccionCerrada(servicioId, motivo);
        if (cierrePendiente) await deps.envios?.registrarFalloCierre(servicioId, motivo, true);
        await deps.onInspeccionCerrada?.(servicioId);
        return { servicioId, ...conId, estado: 'INSPECCION_CERRADA', error: motivo };
      }
      await deps.envios?.guardarInspeccion(servicioId, inspeccionId);
    }

    const subirArchivos = () =>
      subirArchivosPendientes(servicioId, {
        repo: deps.archivos,
        fs: deps.fs,
        api: deps.api,
        token: deps.token,
        usuarioId: deps.usuarioId,
        inspeccionServidorId: inspeccionId,
      });
    let subida = await subirArchivos();

    let resultado: ResultadoSincronizacionServicio = {
      servicioId,
      inspeccionId,
      estado: 'SINCRONIZADO',
      archivosSubidos: subida.subidos.length,
    };

    if (pendientes.length > 0) {
      let motivoCierre: string | undefined;
      let respuesta;
      try {
        respuesta = await deps.outbox.enviarLote(
          deps.apiUrl,
          inspeccionId,
          deps.fetchFn,
          async (_id, motivo) => {
            motivoCierre = motivo;
            await deps.onInspeccionCerrada?.(servicioId);
          },
          { agregadoLocalId: servicioId, token: deps.token },
        );
      } catch (error) {
        if (!(error instanceof PermisoDenegadoError)) throw error;
        if (cierrePendiente) await deps.envios?.registrarFalloCierre(servicioId, error.message, true);
        return { servicioId, inspeccionId, estado: 'SIN_PERMISO', error: mensajeSinPermiso(error.message) };
      }
      if (motivoCierre) {
        if (cierrePendiente) await deps.envios?.registrarFalloCierre(servicioId, motivoCierre, true);
        return { servicioId, inspeccionId, estado: 'INSPECCION_CERRADA', error: motivoCierre };
      }
      const quedanPendientes = deps.outbox.obtenerPendientes().some((p) => p.operacion.agregadoId === servicioId);
      const rechazadas = !quedanPendientes && (await deps.outbox.contarRechazadas(servicioId)) > 0;
      if (!respuesta && rechazadas) {
        const demasiadoGrandes = await deps.outbox.contarFallidas(servicioId, CODIGO_DEMASIADO_GRANDE);
        const error = demasiadoGrandes > 0 ? MENSAJE_DEMASIADO_GRANDE : MENSAJE_DATOS_RECHAZADOS;
        return { servicioId, inspeccionId, estado: 'DATOS_RECHAZADOS', error };
      }
      if (!respuesta || quedanPendientes) {
        return { servicioId, inspeccionId, estado: 'ERROR', error: 'El servidor no aceptó el lote; se reintentará.' };
      }
      resultado = { ...resultado, mapa: respuesta.mapa, conflictos: respuesta.conflictos.length };
      if (subida.rechazados.length > 0) {
        // Un 403 al subir puede deberse a que el servidor aún no registraba la evidencia (inspección cerrada antes de
        // que llegaran los datos). Aceptado el lote, se intenta una vez más; si vuelve a rechazarla, queda REJECTED.
        await deps.archivos.reabrirRechazados(subida.rechazados);
        const reintento = await subirArchivos();
        subida = { ...reintento, subidos: [...subida.subidos, ...reintento.subidos] };
        resultado = { ...resultado, archivosSubidos: subida.subidos.length };
      }
      if (rechazadas) return { ...resultado, estado: 'DATOS_RECHAZADOS', error: MENSAJE_DATOS_RECHAZADOS };
    }

    if (subida.fallidos.length > 0) {
      // Los datos ya llegaron; los archivos se reintentan en la próxima pasada. No se cierra hasta que suban.
      return { ...resultado, estado: 'ARCHIVOS_PENDIENTES', archivosFallidos: subida.fallidos };
    }

    if (!cierrePendiente || !envio || !deps.envios) return resultado;
    return await cerrarSiCorresponde(servicioId, inspeccionId, envio.datosCierre, resultado, {
      ...deps,
      envios: deps.envios,
    });
  } catch (error) {
    if (error instanceof SesionVencidaError) {
      return { servicioId, estado: 'SESION_VENCIDA', error: MENSAJE_SESION_VENCIDA };
    }
    return { servicioId, estado: 'ERROR', error: mensaje(error) };
  }
}

/** Último paso: cerrar la inspección, solo si todo lo del servicio llegó al servidor. */
async function cerrarSiCorresponde(
  servicioId: string,
  inspeccionId: string,
  datosCierre: CerrarInspeccion | null,
  resultado: ResultadoSincronizacionServicio,
  deps: DepsSincronizador & { envios: EnviosServicioRepository },
): Promise<ResultadoSincronizacionServicio> {
  // Se cuenta en SQLite, no en la memoria de esta pasada: un dato encolado mientras viajaba el lote (el formulario, la
  // firma del cliente) debe llegar antes que el cierre, que congela el informe. Se cerrará en la próxima pasada.
  if ((await deps.outbox.contarPendientes(servicioId)) > 0) return resultado;
  if ((await deps.outbox.contarRechazadas(servicioId)) > 0) {
    await deps.envios.registrarFalloCierre(servicioId, MENSAJE_OPERACIONES_RECHAZADAS);
    return { ...resultado, estado: 'ERROR', error: MENSAJE_OPERACIONES_RECHAZADAS };
  }
  if (!deps.api.cerrarInspeccion) return resultado;

  const cerrar = deps.api.cerrarInspeccion.bind(deps.api);
  let aviso: string | undefined;
  try {
    try {
      await cerrar(inspeccionId, deps.token, datosCierre);
    } catch (error) {
      // Cerrar la inspección importa más que los insumos: si el servidor rechaza los insumos o equipos (400), se
      // cierra una vez sin ellos y queda el aviso para que la oficina los registre.
      if (!(error instanceof ApiError && error.statusCode === 400 && tieneInsumosOEquipos(datosCierre))) throw error;
      log.warn(`Cierre de ${inspeccionId} sin insumos/equipos: el servidor los rechazó (${error.message}).`);
      await cerrar(inspeccionId, deps.token, null);
      aviso = AVISO_INSUMOS_NO_REGISTRADOS;
    }
  } catch (error) {
    if (error instanceof SesionVencidaError) throw error;
    if (esRechazoPermanente(error)) {
      const motivo = mensaje(error);
      await deps.envios.registrarFalloCierre(servicioId, motivo, true);
      return { ...resultado, estado: 'CIERRE_DENEGADO', error: motivo };
    }
    await deps.envios.registrarFalloCierre(servicioId, mensaje(error));
    return { ...resultado, estado: 'ERROR', error: mensaje(error) };
  }
  await deps.envios.marcarCerrado(servicioId, aviso);
  return { ...resultado, estado: 'CERRADO', ...(aviso ? { aviso } : {}) };
}

function tieneInsumosOEquipos(datos: CerrarInspeccion | null): boolean {
  return Boolean(datos && ((datos.consumos?.length ?? 0) > 0 || (datos.equiposIds?.length ?? 0) > 0));
}

/** Sincroniza todos los servicios con operaciones pendientes o con el cierre pendiente, uno por uno. */
export async function sincronizarPendientes(deps: DepsSincronizador): Promise<ResultadoSincronizacionServicio[]> {
  // 0. Planos creados en el teléfono: primero, para que las estaciones que los usan tengan plano en el servidor.
  let planosSinSubir = new Set<string>();
  if (deps.usuarioId && deps.planosLocales?.usuarioId === deps.usuarioId) {
    try {
      const resultadoPlanos = await sincronizarPlanosLocales({
        repo: deps.planosLocales,
        fs: deps.fs,
        api: deps.api as unknown as ClientePlanos,
        token: deps.token,
        sesionVigente: deps.sesionVigente,
      });
      // Un plano que no sube no debe quedar en silencio: el motivo queda en el log del dispositivo.
      for (const f of resultadoPlanos.fallidos) log.warn(`Plano ${f.planoId} sin subir: ${f.error}`);
    } catch (error) {
      if (error instanceof SesionVencidaError) return [];
      log.warn('Cola de planos pendiente:', error);
    }
    planosSinSubir = new Set((await deps.planosLocales.listarPendientes()).map((p) => p.id));
  }

  const conOperaciones = deps.outbox.obtenerPendientes().map((p) => p.operacion.agregadoId);
  const porCerrar = deps.envios ? await deps.envios.listarCierresPendientes() : [];
  const conArchivos = deps.usuarioId ? await deps.archivos.listarInspeccionesConArchivosPendientes(deps.usuarioId) : [];
  const servicios = [...new Set([...conOperaciones, ...porCerrar, ...conArchivos])];
  const resultados: ResultadoSincronizacionServicio[] = [];
  for (const servicioId of servicios) {
    if (deps.sesionVigente?.() === false) break;
    // Un servicio con estaciones en un plano que aún no está completo en el servidor espera a la próxima pasada.
    if (usaPlanoSinSubir(deps, servicioId, planosSinSubir)) {
      resultados.push({ servicioId, estado: 'ERROR', error: MENSAJE_PLANO_PENDIENTE });
      continue;
    }
    const resultado = await sincronizarServicio(servicioId, deps);
    resultados.push(resultado);
    // Con la sesión vencida ningún otro servicio pasará: se espera a que el técnico vuelva a iniciar sesión.
    if (resultado.estado === 'SESION_VENCIDA') break;
  }
  return resultados;
}

function usaPlanoSinSubir(deps: DepsSincronizador, servicioId: string, planosSinSubir: Set<string>): boolean {
  if (planosSinSubir.size === 0) return false;
  return deps.outbox.obtenerPendientes().some((p) => {
    if (p.operacion.agregadoId !== servicioId) return false;
    const planoId = (p.operacion.payload as { planoId?: unknown }).planoId;
    return typeof planoId === 'string' && planosSinSubir.has(planoId);
  });
}

function mensaje(error: unknown): string {
  if (error instanceof ApiError) {
    const detalles = error.detalles as { message?: unknown; codigo?: unknown } | undefined;
    const detalle = detalles?.message;
    const texto = Array.isArray(detalle)
      ? detalle.filter((m): m is string => typeof m === 'string' && Boolean(m.trim())).join('\n') || error.message
      : error.message;
    // D1: los rechazos definitivos se muestran con la acción a seguir, sin identificadores ni código HTTP.
    if ([400, 403, 404, 409, 410, 422].includes(error.statusCode)) return traducirRechazo({ codigo: detalles?.codigo, mensaje: texto });
    return texto;
  }
  return error instanceof Error ? error.message : String(error);
}

function esRechazoPermanente(error: unknown): error is ApiError {
  return error instanceof ApiError && [400, 403, 404, 410, 422].includes(error.statusCode);
}
