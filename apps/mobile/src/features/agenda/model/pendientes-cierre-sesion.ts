import { obtenerBaseDeDatos } from '../../../shared/db/sqlite';

export interface PendientesCierreSesion {
  /** Servicios en curso, sin finalizar. */
  borradores: number;
  /** Servicios finalizados que el servidor aún no confirma. */
  cierres: number;
  operaciones: number;
  /** Fotos y firmas por enviar. Las de un servicio en curso (DRAFT) no cuentan: se envían al finalizarlo (H-031). */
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
       WHERE usuario_id = ? AND upload_status <> 'DRAFT' AND (upload_status <> 'UPLOADED' OR confirmed_at IS NULL)) AS archivos,
      (SELECT COUNT(*) FROM planos_locales WHERE usuario_id = ? AND estado <> 'LISTO') AS planos;
  `, [usuarioId, usuarioId, usuarioId, usuarioId, usuarioId]);
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Lo que el técnico debe saber antes de salir, o '' si no queda nada por enviar. Al cerrar la sesión los envíos se
 * detienen: la oficina no recibe el servicio hasta que el mismo técnico vuelva a ingresar en ese teléfono.
 */
export function avisoPendientesCierreSesion({ borradores, cierres, operaciones, archivos, planos }: PendientesCierreSesion): string {
  const partes: string[] = [];
  if (cierres > 0) {
    partes.push(
      `Tiene ${plural(cierres, 'servicio finalizado que aún no se envió', 'servicios finalizados que aún no se enviaron')} a la oficina.`,
    );
  }
  const otros = operaciones + archivos + planos;
  if (cierres === 0 && otros > 0) partes.push(`Tiene ${plural(otros, 'dato que aún no se envió', 'datos que aún no se enviaron')} a la oficina.`);
  if (partes.length > 0) {
    partes.push(
      'Si cierra la sesión, quedan guardados en este teléfono, pero no se enviarán hasta que usted vuelva a ingresar aquí con su usuario.',
      'Para enviarlos antes de salir, busque señal y espere a que la barra superior diga «Todo enviado».',
    );
  }
  if (borradores > 0) {
    partes.push(`${partes.length > 0 ? 'Además, tiene' : 'Tiene'} ${plural(borradores, 'servicio sin finalizar: queda guardado', 'servicios sin finalizar: quedan guardados')} en este teléfono.`);
  }
  return partes.join('\n\n');
}
