import { SedesActivasResponse, SedesActivasResponseSchema } from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';

const CLAVE = 'sedes-activas';

/** Última lista de sedes activas y sus servicios, para atender en sede sin conexión (GAF-113). */
export class SedesCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(sedes: SedesActivasResponse): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES (?, ?, ?)
       ON CONFLICT(clave) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [CLAVE, JSON.stringify(sedes), new Date().toISOString()],
    );
  }

  /** null si no hay copia o si lo guardado ya no cumple el contrato. */
  async obtener(): Promise<SedesActivasResponse | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string }>('SELECT payload_json FROM sedes_cache WHERE clave = ?;', [CLAVE]);
    if (!fila) return null;
    try {
      const r = SedesActivasResponseSchema.safeParse(JSON.parse(fila.payload_json));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
}
