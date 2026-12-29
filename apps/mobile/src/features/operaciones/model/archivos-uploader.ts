import { claveEvidenciaDeInspeccion } from '@gafer/contracts';
import { ApiError, SesionVencidaError, subirConRenovacion } from '../../../shared/api/api-client';
import type { FilesystemPort } from '../../../shared/storage/filesystem';
import type { ArchivosLocalRepository, FilaFileLocal } from './archivos-local.repository';

/** Lo que el uploader necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClienteSubidaArchivos {
  solicitarUrlSubida(key: string, contentType: string, token?: string): Promise<{ key: string; uploadUrl: string }>;
  subirAUrlPrefirmada(uploadUrl: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Confirma que la evidencia está en el almacenamiento. false = el servidor aún no la encuentra (409). */
  confirmarEvidencia?(key: string, token?: string): Promise<boolean>;
}

export interface ResultadoSubida {
  subidos: string[];
  /** Fallos que se reintentan en la próxima pasada (sin red, error del servidor...). */
  fallidos: { fileId: string; error: string }[];
  /** Archivos que ya no existen en el teléfono: quedan FAILED y no se reintentan. */
  perdidos: string[];
  /** Evidencias que el servidor no admite (403: inspección cerrada por otro): quedan REJECTED, sin borrar nada. */
  rechazados: string[];
}

/** Estados que no se suben: borrador abierto o terminales (archivo perdido, rechazado por el servidor). */
const ESTADOS_SIN_SUBIDA = new Set<FilaFileLocal['upload_status']>(['DRAFT', 'FAILED', 'REJECTED']);

/**
 * Sube fotos y firmas pendientes. El archivo se guardó en el teléfono con el id local (`INS_<servicioId>`); la clave
 * remota usa el id de la inspección del servidor (`inspeccionServidorId`), que es la que el servidor autoriza. El archivo local NUNCA se borra aquí: solo se marca UPLOADED cuando el
 * almacenamiento confirmó el PUT. Si algo falla queda PENDING y se reintenta en la siguiente pasada.
 *
 * Después de cada PUT se confirma la evidencia al servidor. Esa confirmación no hace fallar el envío: si el servidor
 * todavía no la encuentra (409) o no hay red, se vuelve a confirmar en otra pasada sin subir el archivo de nuevo.
 */
export async function subirArchivosPendientes(
  inspectionId: string,
  deps: {
    repo: ArchivosLocalRepository;
    fs: FilesystemPort;
    api: ClienteSubidaArchivos;
    token?: string;
    usuarioId?: string;
    inspeccionServidorId: string;
  },
): Promise<ResultadoSubida> {
  const archivos: FilaFileLocal[] = await deps.repo.listarPorInspeccion(inspectionId, undefined, deps.usuarioId);
  const resultado: ResultadoSubida = { subidos: [], fallidos: [], perdidos: [], rechazados: [] };

  for (const archivo of archivos) {
    if (archivo.upload_status === 'UPLOADED') {
      if (!archivo.confirmed_at && archivo.remote_file_id) {
        await confirmar(archivo.file_id, archivo.remote_file_id, deps);
      }
      continue;
    }
    if (ESTADOS_SIN_SUBIDA.has(archivo.upload_status)) continue;
    const claveRemota =
      claveEvidenciaDeInspeccion(archivo.local_path_relative, deps.inspeccionServidorId) ??
      archivo.local_path_relative;
    try {
      // Un archivo que ya no está en el teléfono nunca subirá: se marca FAILED en vez de fallar en cada pasada.
      if (!(await deps.fs.existe(archivo.local_path_relative))) {
        await deps.repo.marcarFallido(archivo.file_id);
        resultado.perdidos.push(archivo.file_id);
        continue;
      }
      const bytes = await deps.fs.leerBytes(archivo.local_path_relative);
      let key: string;
      try {
        const destino = await subirConRenovacion(
          () => deps.api.solicitarUrlSubida(claveRemota, archivo.mime_type, deps.token),
          url => deps.api.subirAUrlPrefirmada(url, bytes, archivo.mime_type),
        );
        key = destino.key;
      } catch (err) {
        // 403: el servidor no admite la evidencia (inspección cerrada por otro, o técnico sin permiso). Reintentar no
        // cambia nada: queda REJECTED (visible) y se conserva todo en el teléfono. El lote sigue su curso y el
        // servidor responde que la inspección está cerrada, lo que bloquea el borrador como INSPECCION_CERRADA.
        if (err instanceof ApiError && err.statusCode === 403) {
          await deps.repo.marcarRechazado(archivo.file_id);
          resultado.rechazados.push(archivo.file_id);
          continue;
        }
        // 409: la inspección ya se cerró con esta evidencia registrada; ya está en el almacenamiento.
        if (!(err instanceof ApiError && err.statusCode === 409)) throw err;
        key = claveRemota;
      }
      await deps.repo.marcarSubido(archivo.file_id, key);
      resultado.subidos.push(archivo.file_id);
      await confirmar(archivo.file_id, key, deps);
    } catch (err) {
      // Con la sesión vencida ningún otro archivo subirá: se corta la pasada y se avisa al técnico.
      if (err instanceof SesionVencidaError) throw err;
      resultado.fallidos.push({ fileId: archivo.file_id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return resultado;
}

async function confirmar(
  fileId: string,
  key: string,
  deps: { repo: ArchivosLocalRepository; api: ClienteSubidaArchivos; token?: string },
): Promise<void> {
  if (!deps.api.confirmarEvidencia) return;
  try {
    if (await deps.api.confirmarEvidencia(key, deps.token)) await deps.repo.marcarConfirmado(fileId);
  } catch {
    // Sin red o error del servidor: se vuelve a confirmar en la próxima pasada.
  }
}
