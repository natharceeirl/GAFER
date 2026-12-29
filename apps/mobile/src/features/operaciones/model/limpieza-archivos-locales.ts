import { obtenerBaseDeDatos, type SqliteDatabasePort } from '../../../shared/db/sqlite';
import { obtenerFilesystem, type FilesystemPort } from '../../../shared/storage/filesystem';

const MS_POR_DIA = 86_400_000;

/** Retira copias locales antiguas y conserva la metadata de las evidencias confirmadas. */
export async function limpiarArchivosLocales(
  usuarioId: string,
  deps: { db?: SqliteDatabasePort; fs?: FilesystemPort; ahora?: number } = {},
): Promise<number> {
  const dias = Number(process.env.EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS);
  if (!usuarioId || !Number.isFinite(dias) || dias <= 0) return 0;
  const limite = new Date((deps.ahora ?? Date.now()) - dias * MS_POR_DIA);
  if (!Number.isFinite(limite.getTime())) return 0;

  const db = deps.db ?? obtenerBaseDeDatos();
  const fs = deps.fs ?? obtenerFilesystem();
  // La transacción serializa la comprobación y el borrado con la creación de borradores y operaciones.
  return db.withExclusiveTransactionAsync(async tx => {
    const archivos = await tx.getAllAsync<{ local_path_relative: string }>(`
      SELECT f.local_path_relative FROM files_local f
      WHERE f.usuario_id = ? AND f.upload_status = 'UPLOADED' AND f.confirmed_at IS NOT NULL
        AND f.pinned = 0 AND julianday(f.captured_at) < julianday(?)
        AND NOT EXISTS (
          SELECT 1 FROM borradores_inspeccion b
          WHERE b.servicio_id = f.inspection_id AND b.sync_status NOT IN ('LOCKED', 'CLOSED')
        )
        AND NOT EXISTS (
          SELECT 1 FROM sync_outbox o
          WHERE o.aggregate_id = f.inspection_id AND o.status IN ('PENDING', 'FAILED', 'REJECTED')
        )
        AND NOT EXISTS (
          SELECT 1 FROM envios_servicio e
          WHERE e.servicio_id = f.inspection_id AND e.cierre IN ('PENDIENTE', 'ESPERANDO_SECCIONES', 'RECHAZADO')
        )
        AND NOT EXISTS (
          SELECT 1 FROM files_local otra
          WHERE otra.local_path_relative = f.local_path_relative AND otra.file_id <> f.file_id
        );
    `, [usuarioId, limite.toISOString()]);

    let eliminados = 0;
    for (const { local_path_relative: ruta } of archivos) {
      if (!(await fs.existe(ruta))) continue;
      await fs.eliminar(ruta);
      eliminados += 1;
    }
    return eliminados;
  });
}
