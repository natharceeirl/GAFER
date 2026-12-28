import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import { GaferDatabase } from '../../../database/types';
import {
  CumplimientoRecomendacion,
  RecomendacionesClienteRepository,
  RegistroRecomendaciones,
} from '../../domain/ports/recomendaciones-cliente.repository';

@Injectable()
export class KyselyRecomendacionesClienteRepository implements RecomendacionesClienteRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async cliente(clienteId: string) {
    const fila = await this.db.selectFrom('clientes')
      .select(sql<unknown>`campos_extra -> 'recomendacionesCumplidas'`.as('cumplimientos'))
      .where('id', '=', clienteId)
      .executeTakeFirst();
    if (!fila) return null;

    const { cumplimientos } = fila;
    return {
      cumplimientos: cumplimientos && typeof cumplimientos === 'object' && !Array.isArray(cumplimientos)
        ? cumplimientos as Record<string, unknown>
        : {},
    };
  }

  async registros(clienteId: string): Promise<RegistroRecomendaciones[]> {
    // Como en el informe, prevalece la última versión del dispositivo de cada formulario o acta.
    const { rows } = await sql<RegistroRecomendaciones>`
      SELECT DISTINCT ON (i.id, a.accion)
        i.id AS "inspeccionId",
        to_char(i.fecha_ejecucion, 'YYYY-MM-DD') AS fecha,
        CASE a.accion
          WHEN 'REGISTRO_SERVICIO_CAMPO' THEN a.payload_nuevo -> 'recomendaciones'
          WHEN 'REGISTRO_SERVICIO_DRT' THEN a.payload_nuevo -> 'resultadosRecomendaciones'
        END AS textos
      FROM inspecciones i
      JOIN servicios_contratados s ON s.id = i.servicio_id
      JOIN proyectos p ON p.id = s.proyecto_id
      JOIN inspecciones_auditoria a ON a.inspeccion_id = i.id
      WHERE p.cliente_id = ${clienteId}
        AND a.accion IN ('REGISTRO_SERVICIO_CAMPO', 'REGISTRO_SERVICIO_DRT')
      ORDER BY i.id, a.accion, a.payload_nuevo ->> 'clienteTimestamp' DESC NULLS LAST, a.server_received_at DESC, a.id DESC
    `.execute(this.db);
    return rows;
  }

  async guardarCumplimiento(clienteId: string, clave: string, cumplimiento: CumplimientoRecomendacion): Promise<boolean> {
    const { rows } = await sql<{ id: string }>`
      UPDATE clientes
      SET campos_extra = jsonb_set(
        campos_extra,
        '{recomendacionesCumplidas}',
        (CASE WHEN jsonb_typeof(campos_extra -> 'recomendacionesCumplidas') = 'object'
          THEN campos_extra -> 'recomendacionesCumplidas'
          ELSE '{}'::jsonb
        END) || jsonb_build_object(${clave}::text, ${JSON.stringify(cumplimiento)}::jsonb)
      ),
      updated_at = now()
      WHERE id = ${clienteId}
      RETURNING id
    `.execute(this.db);
    return rows.length > 0;
  }
}
