import { AgendaResponse, AgendaResponseSchema } from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';

/** Última agenda recibida del servidor, por técnico y fecha, para mostrarla sin conexión (GAF-112). */
export class AgendaCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(usuarioId: string, agenda: AgendaResponse): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO agenda_cache (usuario_id, fecha, payload_json, actualizado_en) VALUES (?, ?, ?, ?)
       ON CONFLICT(usuario_id, fecha) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [usuarioId, agenda.fecha, JSON.stringify(agenda), new Date().toISOString()],
    );
  }

  /** Devuelve null si no hay agenda guardada o si lo guardado ya no cumple el contrato. */
  async obtener(usuarioId: string, fecha: string): Promise<AgendaResponse | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string }>(
      'SELECT payload_json FROM agenda_cache WHERE usuario_id = ? AND fecha = ?;',
      [usuarioId, fecha],
    );
    if (!fila) return null;
    try {
      const r = AgendaResponseSchema.safeParse(JSON.parse(fila.payload_json));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
}
