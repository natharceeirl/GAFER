import { MapaVisita, MapaVisitaSchema } from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';

/** Último mapa de visita recibido por plano (colores de ícono y aura), para verlo sin conexión. */
export class MapaVisitaCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(planoId: string, mapa: MapaVisita): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO mapa_visita_cache (plano_id, payload_json, actualizado_en) VALUES (?, ?, ?)
       ON CONFLICT(plano_id) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [planoId, JSON.stringify(mapa), new Date().toISOString()],
    );
  }

  /** null si no hay copia o si lo guardado ya no cumple el contrato. */
  async obtener(planoId: string): Promise<MapaVisita | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string }>(
      'SELECT payload_json FROM mapa_visita_cache WHERE plano_id = ?;',
      [planoId],
    );
    if (!fila) return null;
    try {
      const r = MapaVisitaSchema.safeParse(JSON.parse(fila.payload_json));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
}
