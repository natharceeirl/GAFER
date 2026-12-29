import type { LoteDisponibleAgenda } from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import type { LotesDescargados } from './lotes-inventario';

interface Fila {
  payload_json: string;
  actualizado_en: string;
}
interface ServicioConInsumos {
  insumosAutorizados?: Array<{ insumoId?: string; lotesDisponibles?: LoteDisponibleAgenda[] }>;
}

/**
 * Lotes por insumo de la descarga más reciente que hay en el teléfono (agenda del técnico o servicios por sede), con la
 * hora en que se recibieron. Lee las copias que ya se guardan para trabajar sin conexión: no pide nada a la red.
 */
export class LotesDescargadosRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  async obtener(usuarioId: string): Promise<Map<string, LotesDescargados>> {
    const filas = [
      await this.db.getFirstAsync<Fila>(
        'SELECT payload_json, actualizado_en FROM agenda_cache WHERE usuario_id = ? ORDER BY actualizado_en DESC LIMIT 1;',
        [usuarioId],
      ),
      await this.db.getFirstAsync<Fila>("SELECT payload_json, actualizado_en FROM sedes_cache WHERE clave = 'sedes-activas';", []),
    ].filter((f): f is Fila => Boolean(f));

    const porInsumo = new Map<string, LotesDescargados>();
    for (const fila of filas) {
      for (const servicio of serviciosDe(fila.payload_json)) {
        for (const { insumoId, lotesDisponibles } of servicio.insumosAutorizados ?? []) {
          if (!insumoId || !Array.isArray(lotesDisponibles)) continue;
          const previo = porInsumo.get(insumoId);
          if (!previo || previo.actualizadoEn < fila.actualizado_en) {
            porInsumo.set(insumoId, { lotes: lotesDisponibles, actualizadoEn: fila.actualizado_en });
          }
        }
      }
    }
    return porInsumo;
  }
}

function serviciosDe(json: string): ServicioConInsumos[] {
  try {
    const datos = JSON.parse(json) as { visitas?: ServicioConInsumos[]; sedes?: Array<{ servicios?: ServicioConInsumos[] }> };
    return [...(datos.visitas ?? []), ...(datos.sedes ?? []).flatMap((s) => s.servicios ?? [])];
  } catch {
    return [];
  }
}
