import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type { HistorialServiciosQuery, ServicioHistorial, TipoServicio } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { DocumentoCarpetaDatos, ExpedienteClienteRepository } from '../../domain/ports/expediente-cliente.repository';

/** Inspección cerrada en campo (la misma definición que el resto del panel). */
const ESTADOS_EJECUTADA = sql`('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO')`;

interface FilaHistorial {
  id: string;
  codigo_inspeccion: string;
  fecha: string;
  tipo_servicio: TipoServicio;
  proyecto_id: string;
  proyecto_nombre: string;
  tecnicos: unknown;
  estado: ServicioHistorial['estado'];
  documento_id: string | null;
  documento_codigo: string | null;
}

interface FilaCarpeta {
  id: string;
  codigo: string;
  tipo: DocumentoCarpetaDatos['tipo'];
  estado: DocumentoCarpetaDatos['estado'];
  fecha: string;
  proyecto_nombre: string | null;
  tipo_servicio: TipoServicio | null;
}

/** Nombres de `tecnicos_participantes` ([{ id, nombre }]); lo que no tenga nombre se ignora. */
function nombresDeTecnicos(crudo: unknown): string[] {
  const lista: unknown = typeof crudo === 'string' ? JSON.parse(crudo) : crudo;
  if (!Array.isArray(lista)) return [];
  return lista.flatMap((t: unknown) => {
    const nombre = t && typeof t === 'object' ? (t as { nombre?: unknown }).nombre : null;
    return typeof nombre === 'string' && nombre.trim() ? [nombre.trim()] : [];
  });
}

/** Lecturas del expediente acumulativo; las definiciones están en @gafer/contracts (expediente.ts). */
@Injectable()
export class KyselyExpedienteClienteRepository implements ExpedienteClienteRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async cliente(clienteId: string): Promise<{ codigoCorto: string } | null> {
    const fila = await this.db.selectFrom('clientes').select('codigo_corto').where('id', '=', clienteId).executeTakeFirst();
    return fila ? { codigoCorto: fila.codigo_corto } : null;
  }

  async historial(clienteId: string, { orden, limit, offset, proyectoId, tipoServicio }: HistorialServiciosQuery) {
    const condiciones = sql`
      p.cliente_id = ${clienteId}::uuid
      AND i.estado IN ${ESTADOS_EJECUTADA}
      ${proyectoId ? sql`AND p.id = ${proyectoId}::uuid` : sql``}
      ${tipoServicio ? sql`AND s.tipo_servicio = ${tipoServicio}` : sql``}
    `;
    const ordenar =
      orden === 'servicio'
        ? sql`s.tipo_servicio, i.fecha_ejecucion DESC, i.hora_inicio DESC NULLS LAST, i.codigo_inspeccion DESC, i.id`
        : sql`i.fecha_ejecucion DESC, i.hora_inicio DESC NULLS LAST, i.codigo_inspeccion DESC, i.id`;

    const [{ rows: conteo }, { rows }] = await Promise.all([
      sql<{ total: number }>`
        SELECT count(*)::int AS total
          FROM inspecciones i
          JOIN servicios_contratados s ON s.id = i.servicio_id
          JOIN proyectos p ON p.id = s.proyecto_id
         WHERE ${condiciones}
      `.execute(this.db),
      sql<FilaHistorial>`
        SELECT i.id, i.codigo_inspeccion, to_char(i.fecha_ejecucion, 'YYYY-MM-DD') AS fecha, s.tipo_servicio,
               p.id AS proyecto_id, p.nombre AS proyecto_nombre, i.tecnicos_participantes AS tecnicos, i.estado,
               inf.id AS documento_id, inf.codigo AS documento_codigo
          FROM inspecciones i
          JOIN servicios_contratados s ON s.id = i.servicio_id
          JOIN proyectos p ON p.id = s.proyecto_id
          -- El INFORME vigente de la inspección (uno por inspección; se ignora uno anulado).
          LEFT JOIN LATERAL (
            SELECT d.id, d.codigo
              FROM documentos d
             WHERE d.inspeccion_id = i.id AND d.tipo = 'INFORME' AND d.estado <> 'ANULADO'
             ORDER BY d.created_at DESC
             LIMIT 1
          ) inf ON TRUE
         WHERE ${condiciones}
         ORDER BY ${ordenar}
         LIMIT ${limit} OFFSET ${offset}
      `.execute(this.db),
    ]);

    return {
      total: conteo[0]?.total ?? 0,
      items: rows.map((f) => ({
        inspeccionId: f.id,
        codigoInspeccion: f.codigo_inspeccion,
        fecha: f.fecha,
        tipoServicio: f.tipo_servicio,
        proyectoId: f.proyecto_id,
        proyectoNombre: f.proyecto_nombre,
        tecnicos: nombresDeTecnicos(f.tecnicos),
        estado: f.estado,
        documentoId: f.documento_id,
        documentoCodigo: f.documento_codigo,
      })),
    };
  }

  async carpeta(clienteId: string): Promise<DocumentoCarpetaDatos[]> {
    // El servicio sale de la inspección (INFORME), del servicio certificado (CERTIFICADO) o de la visita (REPORTE).
    const { rows } = await sql<FilaCarpeta>`
      SELECT d.id, d.codigo, d.tipo, d.estado, to_char(d.fecha, 'YYYY-MM-DD') AS fecha,
             COALESCE(pd.nombre, ps.nombre) AS proyecto_nombre, s.tipo_servicio
        FROM documentos d
        LEFT JOIN proyectos pd ON pd.id = d.proyecto_id
        LEFT JOIN inspecciones i ON i.id = d.inspeccion_id
        LEFT JOIN certificados_saneamiento cs ON cs.documento_id = d.id
        LEFT JOIN reportes_roedores rr ON rr.documento_id = d.id
        LEFT JOIN visitas v ON v.id = rr.visita_id
        LEFT JOIN servicios_contratados s ON s.id = COALESCE(i.servicio_id, cs.servicio_id, v.servicio_id)
        LEFT JOIN proyectos ps ON ps.id = s.proyecto_id
       WHERE d.cliente_id = ${clienteId}::uuid
         AND d.estado IN ('APROBADO', 'ENVIADO')
         AND d.codigo IS NOT NULL
       ORDER BY d.fecha DESC, d.codigo DESC
    `.execute(this.db);

    return rows.map((f) => ({
      documentoId: f.id,
      codigo: f.codigo,
      tipo: f.tipo,
      estado: f.estado,
      fecha: f.fecha,
      proyectoNombre: f.proyecto_nombre,
      tipoServicio: f.tipo_servicio,
    }));
  }
}
