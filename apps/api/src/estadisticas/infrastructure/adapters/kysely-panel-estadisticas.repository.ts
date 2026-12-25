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
    const { rows } = await sql<FilaResumen>`
      SELECT
        c.id AS cliente_id,
        c.codigo_corto,
        c.razon_social,
        (SELECT to_char(max(i.fecha_ejecucion), 'YYYY-MM-DD')
           FROM inspecciones i
           JOIN servicios_contratados s ON s.id = i.servicio_id
           JOIN proyectos p ON p.id = s.proyecto_id
          WHERE p.cliente_id = c.id AND i.estado IN ${ESTADOS_EJECUTADA} ${servicioDelTipo(tipoServicio)}) AS ultimo_servicio,
        (SELECT to_char(min(v.fecha), 'YYYY-MM-DD')
           FROM visitas v
          WHERE v.cliente_id = c.id AND v.fecha >= ${hoy}::date AND NOT ${VISITA_EJECUTADA} ${visitaDelTipo(tipoServicio)}) AS proxima_visita,
        (SELECT to_char(min(u.ultima + s.vigencia_dias), 'YYYY-MM-DD')
           FROM servicios_contratados s
           JOIN proyectos p ON p.id = s.proyecto_id
           CROSS JOIN LATERAL (
             SELECT max(i.fecha_ejecucion) AS ultima
               FROM inspecciones i
              WHERE i.servicio_id = s.id AND i.estado IN ${ESTADOS_EJECUTADA}
           ) u
          WHERE p.cliente_id = c.id
            AND s.estado = 'ACTIVO'
            AND s.requiere_certificado
            AND s.vigencia_dias IS NOT NULL
            AND u.ultima IS NOT NULL
            ${servicioDelTipo(tipoServicio)}) AS proximo_vencimiento,
        (SELECT count(*)::int
           FROM visitas v
          WHERE v.cliente_id = c.id AND v.fecha BETWEEN ${desde}::date AND LEAST(${hasta}::date, ${hoy}::date)
            ${visitaDelTipo(tipoServicio)}) AS programadas,
        (SELECT count(*)::int
           FROM visitas v
          WHERE v.cliente_id = c.id AND v.fecha BETWEEN ${desde}::date AND LEAST(${hasta}::date, ${hoy}::date)
            AND ${VISITA_EJECUTADA} ${visitaDelTipo(tipoServicio)}) AS ejecutadas
      FROM clientes c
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
        SELECT i.estado, i.tecnicos_participantes
          FROM inspecciones i
          JOIN servicios_contratados s ON s.id = i.servicio_id
          JOIN proyectos p ON p.id = s.proyecto_id, periodo
         WHERE i.fecha_ejecucion BETWEEN periodo.desde AND periodo.hasta
           ${clienteId ? sql`AND p.cliente_id = ${clienteId}::uuid` : sql``}
           ${proyectoId ? sql`AND p.id = ${proyectoId}::uuid` : sql``}
           ${servicioDelTipo(tipoServicio)}
      ),
      tecnicos AS (
        SELECT p.id, p.nombres || ' ' || p.apellidos AS nombre
          FROM personal p
         WHERE p.cargo = 'TECNICO_OPERADOR'
           AND (${tecnico}::uuid IS NULL OR p.id = ${tecnico}::uuid)
           AND (
             p.estado = 'ACTIVO'
             OR EXISTS (SELECT 1 FROM visitas_periodo vp WHERE vp.tecnico_titular_id = p.id)
             OR EXISTS (
               SELECT 1 FROM inspecciones_periodo ip
                WHERE ip.tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', p.id::text))
             )
           )
      )
      SELECT
        t.id AS tecnico_id,
        t.nombre AS tecnico_nombre,
        (SELECT count(*)::int FROM visitas_periodo vp WHERE vp.tecnico_titular_id = t.id) AS programadas,
        (SELECT count(*)::int FROM visitas_periodo vp WHERE vp.tecnico_titular_id = t.id AND vp.ejecutada) AS ejecutadas,
        (SELECT count(*)::int FROM inspecciones_periodo ip
          WHERE ip.estado IN ${ESTADOS_EJECUTADA}
            AND ip.tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', t.id::text))) AS cerradas,
        (SELECT count(*)::int FROM inspecciones_periodo ip
          WHERE ip.estado IN ${ESTADOS_ABIERTA}
            AND ip.tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', t.id::text))) AS abiertas
      FROM tecnicos t
      UNION ALL
      SELECT
        NULL,
        NULL,
        (SELECT count(*)::int FROM visitas_periodo vp WHERE vp.tecnico_titular_id IS NULL),
        (SELECT count(*)::int FROM visitas_periodo vp WHERE vp.tecnico_titular_id IS NULL AND vp.ejecutada),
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
