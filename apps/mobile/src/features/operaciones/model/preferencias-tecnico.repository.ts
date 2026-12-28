import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { esFirmaDataUriValida } from './firma-svg';

export interface PreferenciasTecnico {
  dni?: string;
  cargo?: string;
  /** Firma del técnico (data URL PNG) para reutilizarla en el próximo servicio. */
  firmaDataUri?: string;
}

interface Fila {
  dni: string | null;
  cargo: string | null;
  firma_data_uri: string | null;
}

/** DNI, cargo y firma del técnico que usa este teléfono. Viven solo en el teléfono, por usuario (GAFER, B4). */
export class PreferenciasTecnicoRepository {
  constructor(private readonly dbInyectada?: SqliteDatabasePort) {}

  /** La base se resuelve al usarla: crear el repositorio nunca falla aunque SQLite aún no esté lista. */
  private get db(): SqliteDatabasePort {
    return this.dbInyectada ?? obtenerBaseDeDatos();
  }

  async obtener(tecnicoId: string): Promise<PreferenciasTecnico> {
    const fila = await this.db.getFirstAsync<Fila>(
      'SELECT dni, cargo, firma_data_uri FROM preferencias_tecnico WHERE usuario_id = ?;',
      [tecnicoId],
    );
    if (!fila) return {};
    return {
      ...(fila.dni ? { dni: fila.dni } : {}),
      ...(fila.cargo ? { cargo: fila.cargo } : {}),
      ...(fila.firma_data_uri ? { firmaDataUri: fila.firma_data_uri } : {}),
    };
  }

  async guardarFirmaHabitual(tecnicoId: string, firmaDataUri: string): Promise<void> {
    const firma = firmaDataUri.trim();
    if (!esFirmaDataUriValida(firma)) throw new Error('La firma habitual debe ser una imagen válida.');
    await this.guardar(tecnicoId, { firmaDataUri: firma });
  }

  async eliminarFirmaHabitual(tecnicoId: string): Promise<void> {
    await this.db.runAsync(
      'UPDATE preferencias_tecnico SET firma_data_uri = NULL, actualizado_en = ? WHERE usuario_id = ?;',
      [new Date().toISOString(), tecnicoId],
    );
  }

  /** Actualiza solo lo indicado; lo demás se conserva. */
  async guardar(tecnicoId: string, cambios: PreferenciasTecnico): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO preferencias_tecnico (usuario_id, dni, cargo, firma_data_uri, actualizado_en)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(usuario_id) DO UPDATE SET
         dni = COALESCE(excluded.dni, dni),
         cargo = COALESCE(excluded.cargo, cargo),
         firma_data_uri = COALESCE(excluded.firma_data_uri, firma_data_uri),
         actualizado_en = excluded.actualizado_en;`,
      [tecnicoId, cambios.dni ?? null, cambios.cargo ?? null, cambios.firmaDataUri ?? null, new Date().toISOString()],
    );
  }
}
