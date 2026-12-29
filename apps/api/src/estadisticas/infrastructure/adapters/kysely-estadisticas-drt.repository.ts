import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import { RegistroDrt } from '../../domain/estadisticas-drt';
import { EstadisticasDrtRepository, FiltroRegistrosDrt } from '../../domain/ports/estadisticas-drt.repository';

/** Inspección cerrada en campo (la misma definición que el resto del panel). */
const ESTADOS_EJECUTADA = sql`('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO')`;

interface FilaRegistro {
  inspeccion_id: string;
  codigo_inspeccion: string;
  fecha: string;
  hora: string;
  proyecto_id: string;
  servicio_id: string;
  proyecto_nombre: string;
  codigo_corto: string;
  payload_nuevo: unknown;
}

/** Columnas JSONB: el driver las entrega ya interpretadas, pero se aceptan también como texto. */
function json(valor: unknown): unknown {
  if (typeof valor !== 'string') return valor;
  try {
    return JSON.parse(valor);
  } catch {
    return null;
  }
}

/**
 * GAF-106: lecturas de las estadísticas DRT. La fecha de cada inspección es la de su visita: la app sin señal crea la
 * inspección al sincronizar (su `fecha_ejecucion` es ese día), y el monitoreo cuenta en el mes en que se hizo.
 * Sin visita vinculada se usa la fecha de ejecución. El acta vigente de cada inspección es su último REGISTRO_SERVICIO_DRT,
 * con el mismo orden que usa el informe PDF (recepción en el servidor y, a igualdad, la marca del dispositivo).
 */
@Injectable()
export class KyselyEstadisticasDrtRepository implements EstadisticasDrtRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async registrosDrt({ desde, hasta, clienteId, proyectoId }: FiltroRegistrosDrt): Promise<RegistroDrt[]> {
    const { rows } = await sql<FilaRegistro>`
      SELECT DISTINCT ON (i.id)
        i.id AS inspeccion_id,
        i.codigo_inspeccion,
        to_char(COALESCE(v.fecha, i.fecha_ejecucion), 'YYYY-MM-DD') AS fecha,
        to_char(COALESCE(i.hora_inicio, (i.created_at AT TIME ZONE 'America/Lima')::time), 'HH24:MI:SS') AS hora,
        p.id AS proyecto_id,
        s.id AS servicio_id,
        p.nombre AS proyecto_nombre,
        c.codigo_corto,
        a.payload_nuevo
      FROM inspecciones i
      JOIN servicios_contratados s ON s.id = i.servicio_id
      JOIN proyectos p ON p.id = s.proyecto_id
      JOIN clientes c ON c.id = p.cliente_id
      JOIN inspecciones_auditoria a ON a.inspeccion_id = i.id AND a.accion = 'REGISTRO_SERVICIO_DRT'
      LEFT JOIN visitas v ON v.id = i.visita_id
      WHERE i.estado IN ${ESTADOS_EJECUTADA}
        AND COALESCE(v.fecha, i.fecha_ejecucion) BETWEEN ${desde}::date AND ${hasta}::date
        ${clienteId ? sql`AND c.id = ${clienteId}` : sql``}
        ${proyectoId ? sql`AND p.id = ${proyectoId}` : sql``}
      ORDER BY i.id, a.payload_nuevo->>'clienteTimestamp' DESC NULLS LAST, a.server_received_at DESC
    `.execute(this.db);
    return rows.map((f) => ({
      inspeccionId: f.inspeccion_id,
      codigoInspeccion: f.codigo_inspeccion,
      fecha: f.fecha,
      hora: f.hora,
      proyectoId: f.proyecto_id,
      servicioId: f.servicio_id,
      proyectoNombre: f.proyecto_nombre,
      clienteCodigoCorto: f.codigo_corto,
      acta: json(f.payload_nuevo),
    }));
  }

  async nombresDePlanos(planoIds: string[]): Promise<Map<string, string>> {
    // Un planoId de la app que no es un UUID no puede existir: no se consulta (evita un error de tipo en PostgreSQL).
    const validos = planoIds.filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
    if (validos.length === 0) return new Map();
    const filas = await this.db.selectFrom('planos').select(['id', 'nombre']).where('id', 'in', validos).execute();
    return new Map(filas.map((f) => [f.id, f.nombre]));
  }
}
