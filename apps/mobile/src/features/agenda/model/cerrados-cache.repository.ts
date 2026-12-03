import { ResumenServicioTecnico, ResumenServicioTecnicoSchema } from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';

const PREFIJO_CLAVE = 'servicios-cerrados:';

export interface ServiciosCerradosGuardados {
  servicios: ResumenServicioTecnico[];
  /** Momento (ISO) en que se descargó la lista. */
  actualizadoEn: string;
}

/**
 * Última lista de servicios cerrados descargada, por técnico, para verla sin señal.
 * Usa la tabla clave/valor de la caché de sedes (clave por técnico), igual que las otras cachés.
 */
export class CerradosCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(usuarioId: string, servicios: ResumenServicioTecnico[]): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES (?, ?, ?)
       ON CONFLICT(clave) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [PREFIJO_CLAVE + usuarioId, JSON.stringify(servicios), new Date().toISOString()],
    );
  }

  /** null si no hay copia o si lo guardado ya no cumple el contrato. */
  async obtener(usuarioId: string): Promise<ServiciosCerradosGuardados | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string; actualizado_en: string }>(
      'SELECT payload_json, actualizado_en FROM sedes_cache WHERE clave = ?;',
      [PREFIJO_CLAVE + usuarioId],
    );
    if (!fila) return null;
    try {
      const r = ResumenServicioTecnicoSchema.array().safeParse(JSON.parse(fila.payload_json));
      return r.success ? { servicios: r.data, actualizadoEn: fila.actualizado_en } : null;
    } catch {
      return null;
    }
  }
}
