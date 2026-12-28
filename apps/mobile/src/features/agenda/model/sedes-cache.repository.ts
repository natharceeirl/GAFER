import { SedesActivasResponse, SedesActivasResponseSchema, UltimaVisitaServicio, UltimaVisitaServicioSchema } from '@gafer/contracts';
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

/** Última visita de cada servicio abierto en sede: la copia para volver a abrirlo sin señal (§8.2). */
export class UltimaVisitaCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(servicioId: string, ultimaVisita: UltimaVisitaServicio | null): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES (?, ?, ?)
       ON CONFLICT(clave) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [`ultima-visita:${servicioId}`, JSON.stringify(ultimaVisita), new Date().toISOString()],
    );
  }

  /** null si no hay copia, si el servicio no tenía visitas o si lo guardado ya no cumple el contrato. */
  async obtener(servicioId: string): Promise<UltimaVisitaServicio | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string }>(
      'SELECT payload_json FROM sedes_cache WHERE clave = ?;',
      [`ultima-visita:${servicioId}`],
    );
    if (!fila) return null;
    try {
      const r = UltimaVisitaServicioSchema.nullable().safeParse(JSON.parse(fila.payload_json));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
}
