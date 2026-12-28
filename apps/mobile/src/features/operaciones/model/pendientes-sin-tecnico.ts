import type { SqliteDatabasePort } from '../../../shared/db/sqlite/database-port';

/**
 * Envíos y evidencias que quedaron sin técnico al actualizar la app (migración v10: no se pudo deducir el dueño).
 * Como las consultas filtran por técnico, nadie los enviaría nunca. El técnico que usa el teléfono los reclama al
 * sincronizar: un envío propio del mismo servicio manda y el huérfano se conserva sin tocar.
 */
export async function reclamarPendientesSinTecnico(
  db: SqliteDatabasePort,
  usuarioId: string,
): Promise<{ envios: number; archivos: number }> {
  if (!usuarioId.trim()) return { envios: 0, archivos: 0 };
  return db.withExclusiveTransactionAsync(async (tx) => {
    const envios = await tx.runAsync(
      `UPDATE OR IGNORE envios_servicio SET usuario_id = ? WHERE COALESCE(usuario_id, '') = '';`,
      [usuarioId],
    );
    const archivos = await tx.runAsync(
      `UPDATE files_local SET usuario_id = ? WHERE COALESCE(usuario_id, '') = '';`,
      [usuarioId],
    );
    return { envios: envios.changes, archivos: archivos.changes };
  });
}
