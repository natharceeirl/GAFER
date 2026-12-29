import type { CerrarInspeccion } from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { EnviosServicioRepository, type EnvioServicio } from './envios-servicio.repository';
import type { LotesDescargados, UsoLote } from './lotes-inventario';

/** Agendas recientes que se miran para saber si el servidor ya cerró una visita. */
const AGENDAS_REVISADAS = 7;

/**
 * Lo usado en servicios ya cerrados en este teléfono (de cualquier técnico que lo use) que el saldo descargado todavía
 * no refleja. No guarda nada: se calcula cada vez comparando el envío con la hora en que llegaron los lotes, así un
 * reintento o una descarga nueva nunca restan dos veces.
 */
export class UsoSinEnviarRepository {
  constructor(private readonly db: SqliteDatabasePort = obtenerBaseDeDatos()) {}

  /** `servicioAbierto` es el que se está atendiendo: su uso lo escribe el técnico en pantalla y no se resta. */
  async obtener(descargados: ReadonlyMap<string, LotesDescargados>, servicioAbierto?: string): Promise<Map<string, UsoLote[]>> {
    const uso = new Map<string, UsoLote[]>();
    const envios = (await new EnviosServicioRepository(this.db).listar()).filter(
      (e) => e.servicioId !== servicioAbierto && e.cierre !== 'SIN_SOLICITAR' && e.datosCierre?.consumos?.length,
    );
    if (envios.length === 0) return uso;
    const enRevision = await this.visitasEnRevision();
    for (const envio of envios) {
      for (const linea of diferencia(envio)) {
        const recibido = descargados.get(linea.insumoId)?.actualizadoEn;
        if (!recibido || yaReflejado(envio, recibido, enRevision)) continue;
        uso.set(linea.insumoId, [...(uso.get(linea.insumoId) ?? []), linea]);
      }
    }
    return uso;
  }

  /** Visita -> hora de la agenda más antigua, de las recientes, que ya la trae cerrada en el servidor. */
  private async visitasEnRevision(): Promise<Map<string, string>> {
    const filas = await this.db.getAllAsync<{ payload_json: string; actualizado_en: string }>(
      'SELECT payload_json, actualizado_en FROM agenda_cache ORDER BY actualizado_en DESC LIMIT ?;',
      [AGENDAS_REVISADAS],
    );
    const vistas = new Map<string, string>();
    for (const fila of filas) {
      try {
        const { visitas = [] } = JSON.parse(fila.payload_json) as { visitas?: Array<{ id?: string; estadoCampo?: string }> };
        for (const v of visitas) if (v.id && v.estadoCampo === 'EN_REVISION') vistas.set(v.id, fila.actualizado_en);
      } catch {
        // Una copia dañada no dice nada de la visita.
      }
    }
    return vistas;
  }
}

/** ¿Los lotes recibidos a esa hora ya traen descontado este envío? */
function yaReflejado(envio: EnvioServicio, recibido: string, enRevision: ReadonlyMap<string, string>): boolean {
  if (envio.cierre === 'CERRADO' && recibido > envio.actualizadoEn) return true;
  // El cierre pudo llegar al servidor y perderse la respuesta: lo delata una agenda con la visita ya en revisión. En una
  // corrección no sirve, porque la visita ya estuvo en revisión con el envío anterior.
  const vista = envio.visitaId && !envio.datosCierrePrevio ? enRevision.get(envio.visitaId) : undefined;
  return vista !== undefined && recibido >= vista;
}

type Linea = UsoLote & { insumoId: string };

function lineas(datos: CerrarInspeccion | null, signo: 1 | -1): Linea[] {
  return (datos?.consumos ?? [])
    .filter((c) => c.lote?.trim() && Number.isFinite(c.cantidadUtilizada))
    .map((c) => ({
      insumoId: c.insumoId,
      lote: c.lote,
      cantidad: signo * c.cantidadUtilizada,
      ...(c.unidad ? { unidad: c.unidad } : {}),
    }));
}

/** Lo que este cierre cambia en el stock: todo lo usado, o la diferencia con el envío anterior si es una corrección. */
function diferencia(envio: EnvioServicio): Linea[] {
  return [...lineas(envio.datosCierre, 1), ...lineas(envio.datosCierrePrevio, -1)];
}
