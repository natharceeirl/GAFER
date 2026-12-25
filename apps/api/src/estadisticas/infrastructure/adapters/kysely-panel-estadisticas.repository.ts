import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type { TipoServicio } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import type { ClienteUltimoServicioFila } from '../../domain/clientes-sin-servicio';
import {
  ActividadTecnicoDatos,
  FiltroActividades,
  PanelEstadisticasRepository,
  PeriodoConsulta,
  ResumenClienteDatos,
} from '../../domain/ports/panel-estadisticas.repository';

/** Inspección cerrada en campo: la visita vinculada cuenta como ejecutada. Un borrador u OBSERVADO todavía no. */
const ESTADOS_EJECUTADA = sql`('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO')`;
const ESTADOS_ABIERTA = sql`('BORRADOR', 'OBSERVADO')`;

/** La visita tiene una inspección cerrada vinculada. */
const VISITA_EJECUTADA = sql`EXISTS (
  SELECT 1 FROM inspecciones i WHERE i.visita_id = v.id AND i.estado IN ${ESTADOS_EJECUTADA}
)`;

/** La visita `v` es de un servicio contratado del tipo indicado (sin tipo, no filtra). */
function visitaDelTipo(tipo?: TipoServicio) {
  return tipo
    ? sql`AND EXISTS (SELECT 1 FROM servicios_contratados sv WHERE sv.id = v.servicio_id AND sv.tipo_servicio = ${tipo})`
    : sql``;
}

/** El servicio contratado `s` es del tipo indicado (sin tipo, no filtra). */
function servicioDelTipo(tipo?: TipoServicio) {
  return tipo ? sql`AND s.tipo_servicio = ${tipo}` : sql``;
}

interface FilaResumen {
  cliente_id: string;
  codigo_corto: string;
  razon_social: string;
  ultimo_servicio: string | null;
  proxima_visita: string | null;
  proximo_vencimiento: string | null;
  programadas: number;
  ejecutadas: number;
}

interface FilaActividad {
  tecnico_id: string | null;
  tecnico_nombre: string | null;
  programadas: number;
  ejecutadas: number;
  cerradas: number;
  abiertas: number;
}

/**
 * GAF-71: lecturas del panel sobre clientes, visitas, servicios e inspecciones. Solo consulta; no hay tablas propias.
 * Las visitas programadas del período son las de `desde` hasta el menor entre `hasta` y hoy.
 */
@Injectable()
export class KyselyPanelEstadisticasRepository implements PanelEstadisticasRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async resumenClientes({ desde, hasta, hoy, tipoServicio }: PeriodoConsulta & { tipoServicio?: TipoServicio }): Promise<ResumenClienteDatos[]> {
    // Cada métrica se agrega una vez para toda la cartera (GROUP BY cliente) y se une a los clientes: sin subconsultas
    // por cliente, para que el resumen escale a miles de clientes (spec §1.2).
    const { rows } = await sql<FilaResumen>`
      WITH ejecutadas AS (
        SELECT p.cliente_id, i.servicio_id, i.fecha_ejecucion
          FROM inspecciones i
          JOIN servicios_contratados s ON s.id = i.servicio_id
          JOIN proyectos p ON p.id = s.proyecto_id
         WHERE i.estado IN ${ESTADOS_EJECUTADA} ${servicioDelTipo(tipoServicio)}
      ),
      ultimos AS (
        SELECT cliente_id, max(fecha_ejecucion) AS ultimo FROM ejecutadas GROUP BY cliente_id
      ),
      vencimientos AS (
        -- Spec §4, §7.3: el certificado emitido para la última inspección manda su vencimiento (ingresado al emitirlo).
        SELECT p.cliente_id, min(COALESCE(cert.vigente_hasta, u.ultima + s.vigencia_dias)) AS vence
          FROM (SELECT servicio_id, max(fecha_ejecucion) AS ultima FROM ejecutadas GROUP BY servicio_id) u
          JOIN servicios_contratados s ON s.id = u.servicio_id
          JOIN proyectos p ON p.id = s.proyecto_id
          LEFT JOIN LATERAL (
            SELECT cs.vigente_hasta
              FROM certificados_saneamiento cs
              JOIN documentos d ON d.id = cs.documento_id
             WHERE cs.servicio_id = s.id AND cs.fecha_servicio = u.ultima AND d.estado <> 'ANULADO'
             ORDER BY cs.created_at DESC
             LIMIT 1
          ) cert ON TRUE
         WHERE s.estado = 'ACTIVO' AND s.requiere_certificado AND s.vigencia_dias IS NOT NULL
         GROUP BY p.cliente_id
      ),
      proximas AS (
        SELECT v.cliente_id, min(v.fecha) AS proxima
          FROM visitas v
         WHERE v.fecha >= ${hoy}::date AND NOT ${VISITA_EJECUTADA} ${visitaDelTipo(tipoServicio)}
         GROUP BY v.cliente_id
      ),
      cumplimiento AS (
        SELECT v.cliente_id, count(*)::int AS programadas, count(*) FILTER (WHERE ${VISITA_EJECUTADA})::int AS ejecutadas
          FROM visitas v
         WHERE v.fecha BETWEEN ${desde}::date AND LEAST(${hasta}::date, ${hoy}::date) ${visitaDelTipo(tipoServicio)}
         GROUP BY v.cliente_id
      )
      SELECT
        c.id AS cliente_id,
        c.codigo_corto,
        c.razon_social,
        to_char(u.ultimo, 'YYYY-MM-DD') AS ultimo_servicio,
        to_char(pr.proxima, 'YYYY-MM-DD') AS proxima_visita,
        to_char(ve.vence, 'YYYY-MM-DD') AS proximo_vencimiento,
        COALESCE(cu.programadas, 0) AS programadas,
        COALESCE(cu.ejecutadas, 0) AS ejecutadas
      FROM clientes c
      LEFT JOIN ultimos u ON u.cliente_id = c.id
      LEFT JOIN vencimientos ve ON ve.cliente_id = c.id
      LEFT JOIN proximas pr ON pr.cliente_id = c.id
      LEFT JOIN cumplimiento cu ON cu.cliente_id = c.id
      WHERE c.estado = 'ACTIVO'
        ${
          tipoServicio
            ? sql`AND EXISTS (SELECT 1 FROM servicios_contratados s JOIN proyectos p ON p.id = s.proyecto_id
                               WHERE p.cliente_id = c.id ${servicioDelTipo(tipoServicio)})`
            : sql``
        }
      ORDER BY c.codigo_corto, c.id
    `.execute(this.db);

    return rows.map((f) => ({
      clienteId: f.cliente_id,
      codigoCorto: f.codigo_corto,
      razonSocial: f.razon_social,
      ultimoServicio: f.ultimo_servicio,
      proximaVisita: f.proxima_visita,
      proximoVencimiento: f.proximo_vencimiento,
      visitasProgramadas: f.programadas,
      visitasEjecutadas: f.ejecutadas,
    }));
  }

  async actividadTecnicos({
    desde,
    hasta,
    hoy,
    tecnicoId,
    clienteId,
    proyectoId,
    tipoServicio,
  }: PeriodoConsulta & FiltroActividades): Promise<ActividadTecnicoDatos[]> {
    const tecnico = tecnicoId ?? null;
    const { rows } = await sql<FilaActividad>`
      WITH periodo AS (
        SELECT ${desde}::date AS desde, ${hasta}::date AS hasta, LEAST(${hasta}::date, ${hoy}::date) AS hasta_programadas
      ),
      visitas_periodo AS (
        SELECT v.id, v.tecnico_titular_id, ${VISITA_EJECUTADA} AS ejecutada
          FROM visitas v, periodo
         WHERE v.fecha BETWEEN periodo.desde AND periodo.hasta_programadas
           ${clienteId ? sql`AND v.cliente_id = ${clienteId}::uuid` : sql``}
           ${proyectoId ? sql`AND v.proyecto_id = ${proyectoId}::uuid` : sql``}
           ${visitaDelTipo(tipoServicio)}
      ),
      inspecciones_periodo AS (
        SELECT i.id, i.estado, i.tecnicos_participantes
          FROM inspecciones i
          JOIN servicios_contratados s ON s.id = i.servicio_id
          JOIN proyectos p ON p.id = s.proyecto_id, periodo
         WHERE i.fecha_ejecucion BETWEEN periodo.desde AND periodo.hasta
           ${clienteId ? sql`AND p.cliente_id = ${clienteId}::uuid` : sql``}
           ${proyectoId ? sql`AND p.id = ${proyectoId}::uuid` : sql``}
           ${servicioDelTipo(tipoServicio)}
      ),
      -- Cada técnico de cada inspección una sola vez: se recorre tecnicos_participantes una vez, no una por técnico.
      participaciones AS (
        SELECT DISTINCT ip.id, ip.estado, tp->>'id' AS tecnico_id
          FROM inspecciones_periodo ip
         CROSS JOIN LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(ip.tecnicos_participantes) = 'array' THEN ip.tecnicos_participantes ELSE '[]'::jsonb END
         ) AS tp
      ),
      inspecciones_tecnico AS (
        SELECT tecnico_id,
               count(*) FILTER (WHERE estado IN ${ESTADOS_EJECUTADA})::int AS cerradas,
               count(*) FILTER (WHERE estado IN ${ESTADOS_ABIERTA})::int AS abiertas
          FROM participaciones
         GROUP BY tecnico_id
      ),
      visitas_tecnico AS (
        SELECT tecnico_titular_id, count(*)::int AS programadas, count(*) FILTER (WHERE ejecutada)::int AS ejecutadas
          FROM visitas_periodo
         GROUP BY tecnico_titular_id
      ),
      tecnicos AS (
        SELECT p.id, p.nombres || ' ' || p.apellidos AS nombre
          FROM personal p
         WHERE p.cargo = 'TECNICO_OPERADOR'
           AND (${tecnico}::uuid IS NULL OR p.id = ${tecnico}::uuid)
           AND (
             p.estado = 'ACTIVO'
             OR EXISTS (SELECT 1 FROM visitas_tecnico vt WHERE vt.tecnico_titular_id = p.id)
             OR EXISTS (SELECT 1 FROM inspecciones_tecnico it WHERE it.tecnico_id = p.id::text)
           )
      )
      SELECT
        t.id AS tecnico_id,
        t.nombre AS tecnico_nombre,
        COALESCE(vt.programadas, 0) AS programadas,
        COALESCE(vt.ejecutadas, 0) AS ejecutadas,
        COALESCE(it.cerradas, 0) AS cerradas,
        COALESCE(it.abiertas, 0) AS abiertas
      FROM tecnicos t
      LEFT JOIN visitas_tecnico vt ON vt.tecnico_titular_id = t.id
      LEFT JOIN inspecciones_tecnico it ON it.tecnico_id = t.id::text
      UNION ALL
      SELECT
        NULL,
        NULL,
        COALESCE((SELECT programadas FROM visitas_tecnico WHERE tecnico_titular_id IS NULL), 0),
        COALESCE((SELECT ejecutadas FROM visitas_tecnico WHERE tecnico_titular_id IS NULL), 0),
        0,
        0
      WHERE ${tecnico}::uuid IS NULL
    `.execute(this.db);

    return rows.map((f) => ({
      tecnicoId: f.tecnico_id,
      tecnicoNombre: f.tecnico_nombre,
      visitasProgramadas: f.programadas,
      visitasEjecutadas: f.ejecutadas,
      inspeccionesCerradas: f.cerradas,
      inspeccionesAbiertas: f.abiertas,
    }));
  }

  async clientesUltimoServicio(tipoServicio?: TipoServicio): Promise<ClienteUltimoServicioFila[]> {
    // Sin tipo: el alta del cliente. Con tipo: la contratación del primer servicio ACTIVO de ese tipo.
    const alta = tipoServicio
      ? sql`(SELECT to_char(min(s.created_at AT TIME ZONE 'America/Lima'), 'YYYY-MM-DD')
               FROM servicios_contratados s JOIN proyectos p ON p.id = s.proyecto_id
              WHERE p.cliente_id = c.id AND s.estado = 'ACTIVO' ${servicioDelTipo(tipoServicio)})`
      : sql`to_char(c.created_at AT TIME ZONE 'America/Lima', 'YYYY-MM-DD')`;
    const { rows } = await sql<{ id: string; codigo_corto: string; razon_social: string; alta: string; ultimo: string | null }>`
      SELECT c.id, c.codigo_corto, c.razon_social, ${alta} AS alta,
             (SELECT to_char(max(i.fecha_ejecucion), 'YYYY-MM-DD')
                FROM inspecciones i
                JOIN servicios_contratados s ON s.id = i.servicio_id
                JOIN proyectos p ON p.id = s.proyecto_id
               WHERE p.cliente_id = c.id AND i.estado IN ${ESTADOS_EJECUTADA} ${servicioDelTipo(tipoServicio)}) AS ultimo
        FROM clientes c
       WHERE c.estado = 'ACTIVO'
         ${
           tipoServicio
             ? sql`AND EXISTS (SELECT 1 FROM servicios_contratados s JOIN proyectos p ON p.id = s.proyecto_id
                                WHERE p.cliente_id = c.id AND s.estado = 'ACTIVO' ${servicioDelTipo(tipoServicio)})`
             : sql``
         }
       ORDER BY c.codigo_corto, c.id
    `.execute(this.db);

    return rows.map((f) => ({ clienteId: f.id, codigoCorto: f.codigo_corto, razonSocial: f.razon_social, ultimoServicio: f.ultimo, alta: f.alta }));
  }
}
