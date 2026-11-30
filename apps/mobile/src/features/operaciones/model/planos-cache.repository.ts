import { Plano, PlanoSchema } from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';

/** Última lista de planos recibida por proyecto, para elegir el plano de una estación sin conexión (GAF-111). */
export class PlanosCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(proyectoId: string, planos: Plano[]): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO planos_cache (proyecto_id, payload_json, actualizado_en) VALUES (?, ?, ?)
       ON CONFLICT(proyecto_id) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [proyectoId, JSON.stringify(planos), new Date().toISOString()],
    );
  }

  /** null si no hay copia o si lo guardado ya no cumple el contrato. */
  async obtener(proyectoId: string): Promise<Plano[] | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string }>(
      'SELECT payload_json FROM planos_cache WHERE proyecto_id = ?;',
      [proyectoId],
    );
    if (!fila) return null;
    try {
      const r = PlanoSchema.array().safeParse(JSON.parse(fila.payload_json));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
}
