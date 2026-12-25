import { ConfiguracionFormularioSchema, type ConfiguracionFormulario } from '@gafer/contracts';
import { ErrorDeConexion, SesionVencidaError } from '../../../shared/api/api-client';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { log } from '../../../shared/log';

const CLAVE = 'configuracion-formulario';

/** Lo que la descarga necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClienteConfiguracionFormulario {
  obtenerConfiguracionFormulario(token?: string): Promise<ConfiguracionFormulario | null>;
}

/**
 * Última configuración del formulario descargada (etiquetas de códigos fijos y campos personalizados), para armar el
 * formulario sin señal (§4.5, §13). Misma tabla clave/valor que las otras cachés; cada descarga reemplaza la copia.
 */
export class ConfiguracionFormularioCacheRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async guardar(configuracion: ConfiguracionFormulario): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO sedes_cache (clave, payload_json, actualizado_en) VALUES (?, ?, ?)
       ON CONFLICT(clave) DO UPDATE SET payload_json = excluded.payload_json, actualizado_en = excluded.actualizado_en;`,
      [CLAVE, JSON.stringify(configuracion), new Date().toISOString()],
    );
  }

  /** null si nunca se descargó o si lo guardado ya no cumple el contrato. */
  async obtener(): Promise<ConfiguracionFormulario | null> {
    const fila = await this.db.getFirstAsync<{ payload_json: string }>('SELECT payload_json FROM sedes_cache WHERE clave = ?;', [CLAVE]);
    if (!fila) return null;
    try {
      const r = ConfiguracionFormularioSchema.safeParse(JSON.parse(fila.payload_json));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }
}

/**
 * Descarga la configuración y reemplaza la copia local. Sin señal, con la sesión vencida o con un servidor que aún no la
 * ofrece no hace nada (se conserva la copia anterior). Devuelve true si la copia se actualizó.
 */
export async function refrescarConfiguracionFormulario(deps: {
  api: Partial<ClienteConfiguracionFormulario>;
  repo: Pick<ConfiguracionFormularioCacheRepository, 'guardar'>;
  token?: string;
}): Promise<boolean> {
  if (typeof deps.api.obtenerConfiguracionFormulario !== 'function') return false;
  try {
    const configuracion = await deps.api.obtenerConfiguracionFormulario(deps.token);
    if (!configuracion) return false;
    await deps.repo.guardar(configuracion);
    return true;
  } catch (error) {
    if (!(error instanceof ErrorDeConexion) && !(error instanceof SesionVencidaError)) {
      log.warn('No se pudo actualizar la configuración del formulario:', error);
    }
    return false;
  }
}
