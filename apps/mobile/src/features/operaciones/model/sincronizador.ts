import type { EstadoMapaSync } from '@gafer/contracts';
import type { OutboxQueue } from '../../../shared/db/outbox';
import type { FilesystemPort } from '../../../shared/storage/filesystem';
import type { ArchivosLocalRepository } from './archivos-local.repository';
import { subirArchivosPendientes, type ClienteSubidaArchivos } from './archivos-uploader';

/** Lo que el sincronizador necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClienteSincronizacion extends ClienteSubidaArchivos {
  asegurarInspeccion(servicioId: string, token?: string): Promise<{ id: string; estado: string }>;
}

export type EstadoSincronizacionServicio =
  | 'SINCRONIZADO'
  | 'SIN_PENDIENTES'
  | 'ARCHIVOS_PENDIENTES'
  | 'INSPECCION_CERRADA'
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
}

export interface DepsSincronizador {
  api: ClienteSincronizacion;
  outbox: OutboxQueue;
  archivos: ArchivosLocalRepository;
  fs: FilesystemPort;
  apiUrl: string;
  token?: string;
  fetchFn?: typeof fetch;
  /** El servidor informó que la inspección ya está cerrada: el teléfono debe bloquear el borrador. */
  onInspeccionCerrada?: (servicioId: string) => void | Promise<void>;
}

/**
 * Sincroniza un servicio con el servidor, en este orden:
 * 1. resuelve (o crea) la inspección del servidor;
 * 2. sube fotos y firmas a su URL firmada;
 * 3. envía el lote de operaciones.
 *
 * Si algún archivo no subió no se envía el lote: así el servidor nunca registra un archivo que no existe en el
 * almacenamiento. Todo queda en el teléfono y se reintenta en la próxima pasada.
 */
export async function sincronizarServicio(
  servicioId: string,
  deps: DepsSincronizador,
): Promise<ResultadoSincronizacionServicio> {
  const pendientes = deps.outbox.obtenerPendientes().filter((p) => p.operacion.agregadoId === servicioId);
  if (pendientes.length === 0) return { servicioId, estado: 'SIN_PENDIENTES' };

  let inspeccionId: string;
  try {
    const inspeccion = await deps.api.asegurarInspeccion(servicioId, deps.token);
    inspeccionId = inspeccion.id;
    if (inspeccion.estado === 'CERRADO') {
      await deps.onInspeccionCerrada?.(servicioId);
      return { servicioId, inspeccionId, estado: 'INSPECCION_CERRADA' };
    }
  } catch (error) {
    return { servicioId, estado: 'ERROR', error: mensaje(error) };
  }

  const subida = await subirArchivosPendientes(servicioId, {
    repo: deps.archivos,
    fs: deps.fs,
    api: deps.api,
    token: deps.token,
    inspeccionServidorId: inspeccionId,
  });
  if (subida.fallidos.length > 0) {
    return {
      servicioId,
      inspeccionId,
      estado: 'ARCHIVOS_PENDIENTES',
      archivosSubidos: subida.subidos.length,
      archivosFallidos: subida.fallidos,
    };
  }

  let cerrada = false;
  try {
    const respuesta = await deps.outbox.enviarLote(
      deps.apiUrl,
      inspeccionId,
      deps.fetchFn,
      async () => {
        cerrada = true;
        await deps.onInspeccionCerrada?.(servicioId);
      },
      { agregadoLocalId: servicioId, token: deps.token },
    );
    if (cerrada) return { servicioId, inspeccionId, estado: 'INSPECCION_CERRADA' };
    if (!respuesta) {
      return { servicioId, inspeccionId, estado: 'ERROR', error: 'El servidor no aceptó el lote; se reintentará.' };
    }
    return {
      servicioId,
      inspeccionId,
      estado: 'SINCRONIZADO',
      mapa: respuesta.mapa,
      archivosSubidos: subida.subidos.length,
      conflictos: respuesta.conflictos.length,
    };
  } catch (error) {
    return { servicioId, inspeccionId, estado: 'ERROR', error: mensaje(error) };
  }
}

/** Sincroniza todos los servicios que tienen operaciones pendientes, uno por uno. */
export async function sincronizarPendientes(deps: DepsSincronizador): Promise<ResultadoSincronizacionServicio[]> {
  const servicios = [...new Set(deps.outbox.obtenerPendientes().map((p) => p.operacion.agregadoId))];
  const resultados: ResultadoSincronizacionServicio[] = [];
  for (const servicioId of servicios) {
    resultados.push(await sincronizarServicio(servicioId, deps));
  }
  return resultados;
}

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
