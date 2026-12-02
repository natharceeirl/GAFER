import { claveEvidenciaDeInspeccion } from '@gafer/contracts';
import type { FilesystemPort } from '../../../shared/storage/filesystem';
import type { ArchivosLocalRepository, FilaFileLocal } from './archivos-local.repository';

/** Lo que el uploader necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClienteSubidaArchivos {
  solicitarUrlSubida(key: string, contentType: string, token?: string): Promise<{ key: string; uploadUrl: string }>;
  subirAUrlPrefirmada(uploadUrl: string, bytes: Uint8Array, contentType: string): Promise<void>;
}

export interface ResultadoSubida {
  subidos: string[];
  fallidos: { fileId: string; error: string }[];
}

/**
 * Sube fotos y firmas pendientes. El archivo se guardó en el teléfono con el id local (`INS_<servicioId>`); la clave
 * remota usa el id de la inspección del servidor (`inspeccionServidorId`), que es la que el servidor autoriza. El archivo local NUNCA se borra aquí: solo se marca UPLOADED cuando el
 * almacenamiento confirmó el PUT. Si algo falla queda PENDING y se reintenta en la siguiente pasada.
 */
export async function subirArchivosPendientes(
  inspectionId: string,
  deps: {
    repo: ArchivosLocalRepository;
    fs: FilesystemPort;
    api: ClienteSubidaArchivos;
    token?: string;
    inspeccionServidorId: string;
  },
): Promise<ResultadoSubida> {
  const archivos: FilaFileLocal[] = await deps.repo.listarPorInspeccion(inspectionId);
  const resultado: ResultadoSubida = { subidos: [], fallidos: [] };

  for (const archivo of archivos) {
    if (archivo.upload_status === 'UPLOADED') continue;
    try {
      const bytes = await deps.fs.leerBytes(archivo.local_path_relative);
      const claveRemota =
        claveEvidenciaDeInspeccion(archivo.local_path_relative, deps.inspeccionServidorId) ??
        archivo.local_path_relative;
      const { key, uploadUrl } = await deps.api.solicitarUrlSubida(
        claveRemota,
        archivo.mime_type,
        deps.token,
      );
      await deps.api.subirAUrlPrefirmada(uploadUrl, bytes, archivo.mime_type);
      await deps.repo.marcarSubido(archivo.file_id, key);
      resultado.subidos.push(archivo.file_id);
    } catch (err) {
      resultado.fallidos.push({ fileId: archivo.file_id, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return resultado;
}
