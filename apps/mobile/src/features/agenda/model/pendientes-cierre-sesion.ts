import { obtenerBaseDeDatos } from '../../../shared/db/sqlite';

interface PendientesCierreSesion {
  borradores: number;
  cierres: number;
  operaciones: number;
  archivos: number;
  planos: number;
}

export async function contarPendientesCierreSesion(usuarioId: string, db = obtenerBaseDeDatos()) {
  return db.getFirstAsync<PendientesCierreSesion>(`
    SELECT
      (SELECT COUNT(*) FROM borradores_inspeccion
       WHERE usuario_id = ? AND sync_status NOT IN ('LOCKED', 'CLOSED')) AS borradores,
      (SELECT COUNT(*) FROM envios_servicio
       WHERE usuario_id = ? AND cierre IN ('PENDIENTE', 'ESPERANDO_SECCIONES', 'RECHAZADO')) AS cierres,
      (SELECT COUNT(*) FROM sync_outbox
       WHERE user_id = ? AND status IN ('PENDING', 'FAILED', 'REJECTED')) AS operaciones,
      (SELECT COUNT(*) FROM files_local
       WHERE usuario_id = ? AND (upload_status <> 'UPLOADED' OR confirmed_at IS NULL)) AS archivos,
      (SELECT COUNT(*) FROM planos_locales WHERE usuario_id = ? AND estado <> 'LISTO') AS planos;
  `, [usuarioId, usuarioId, usuarioId, usuarioId, usuarioId]);
}
