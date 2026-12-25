import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type { TipoServicio, UnidadMedidaInsumo } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { ConsumoAgrupado, InspeccionPorTipo, LineaConsumoCliente } from '../../domain/estadisticas-operacion';
import { EstadisticasOperacionRepository, FiltroInspeccionesEjecutadas } from '../../domain/ports/estadisticas-operacion.repository';

/** Inspección cerrada en campo (la misma definición que el resto del panel). */
const ESTADOS_EJECUTADA = sql`('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO')`;

/** Condiciones comunes: inspección ejecutada del período, con los filtros opcionales de cliente, sede, técnico y tipo. */
function condiciones({ desde, hasta, clienteId, proyectoId, tecnicoId, tipoServicio }: FiltroInspeccionesEjecutadas) {
  return sql`
    i.estado IN ${ESTADOS_EJECUTADA}
    AND i.fecha_ejecucion BETWEEN ${desde}::date AND ${hasta}::date
    ${clienteId ? sql`AND p.cliente_id = ${clienteId}::uuid` : sql``}
    ${proyectoId ? sql`AND p.id = ${proyectoId}::uuid` : sql``}
    ${tecnicoId ? sql`AND i.tecnicos_participantes @> jsonb_build_array(jsonb_build_object('id', ${tecnicoId}::text))` : sql``}
    ${tipoServicio ? sql`AND s.tipo_servicio = ${tipoServicio}` : sql``}
  `;
}

interface FilaTipo {
  fecha: string;
  tipo: TipoServicio;
}

interface FilaConsumo {
  cliente_id: string;
  inspeccion_id: string;
  fecha: string;
  insumo_id: string | null;
  cantidad: unknown;
  unidad: unknown;
  nombre: string | null;
  unidad_medida: UnidadMedidaInsumo | null;
}

interface FilaConsumoAgrupado {
  cliente_id: string;
  insumo_id: string;
  unidad: unknown;
  cantidad: number;
  inspecciones: number;
  nombre: string | null;
  unidad_medida: UnidadMedidaInsumo | null;
}

/** Lecturas de servicios por tipo y consumo de insumos; las definiciones están en @gafer/contracts (estadisticas-operacion.ts). */
@Injectable()
export class KyselyEstadisticasOperacionRepository implements EstadisticasOperacionRepository {
  constructor(private readonly db: Kysely<GaferDatabase>) {}

  async inspeccionesPorTipo(filtro: FiltroInspeccionesEjecutadas): Promise<InspeccionPorTipo[]> {
    const { rows } = await sql<FilaTipo>`
      SELECT to_char(i.fecha_ejecucion, 'YYYY-MM-DD') AS fecha, s.tipo_servicio AS tipo
      FROM inspecciones i
      JOIN servicios_contratados s ON s.id = i.servicio_id
      JOIN proyectos p ON p.id = s.proyecto_id
      WHERE ${condiciones(filtro)}
    `.execute(this.db);
    return rows.map((f) => ({ fecha: f.fecha, tipo: f.tipo }));
  }

  async lineasDeConsumo(filtro: FiltroInspeccionesEjecutadas): Promise<LineaConsumoCliente[]> {
    // El snapshot llega de la app: un insumoId que no es UUID no puede estar en el catálogo (se compara como texto).
    const { rows } = await sql<FilaConsumo>`
      SELECT
        p.cliente_id,
        i.id AS inspeccion_id,
        to_char(i.fecha_ejecucion, 'YYYY-MM-DD') AS fecha,
        linea->>'insumoId' AS insumo_id,
        linea->'cantidadUtilizada' AS cantidad,
        linea->'unidad' AS unidad,
        ins.nombre_comercial AS nombre,
        ins.unidad_medida
      FROM inspecciones i
      JOIN servicios_contratados s ON s.id = i.servicio_id
      JOIN proyectos p ON p.id = s.proyecto_id
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(i.snapshot_catalogos->'insumos') = 'array' THEN i.snapshot_catalogos->'insumos' ELSE '[]'::jsonb END
      ) AS linea
      LEFT JOIN insumos ins ON ins.id::text = linea->>'insumoId'
      WHERE ${condiciones(filtro)}
    `.execute(this.db);
    return rows.map((f) => ({
      clienteId: f.cliente_id,
      inspeccionId: f.inspeccion_id,
      fecha: f.fecha,
      insumoId: f.insumo_id,
      cantidad: f.cantidad,
      unidad: f.unidad,
      insumo: f.nombre !== null && f.unidad_medida !== null ? { nombre: f.nombre, unidad: f.unidad_medida } : null,
    }));
  }

  async consumosPorCliente(filtro: FiltroInspeccionesEjecutadas): Promise<ConsumoAgrupado[]> {
    // Solo las líneas con cantidad numérica positiva (las demás no se cuentan, como en el consumo mensual).
    const { rows } = await sql<FilaConsumoAgrupado>`
      WITH crudas AS (
        SELECT p.cliente_id, i.id AS inspeccion_id, linea->>'insumoId' AS insumo_id, linea->'unidad' AS unidad,
               -- El CASE evita convertir un texto: la cantidad solo cuenta si es un número.
               CASE WHEN jsonb_typeof(linea->'cantidadUtilizada') = 'number' THEN (linea->>'cantidadUtilizada')::numeric END AS cantidad
          FROM inspecciones i
          JOIN servicios_contratados s ON s.id = i.servicio_id
          JOIN proyectos p ON p.id = s.proyecto_id
          CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(i.snapshot_catalogos->'insumos') = 'array' THEN i.snapshot_catalogos->'insumos' ELSE '[]'::jsonb END
          ) AS linea
         WHERE ${condiciones(filtro)}
      ),
      lineas AS (
        SELECT * FROM crudas WHERE cantidad > 0 AND insumo_id IS NOT NULL
      ),
      por_insumo AS (
        SELECT cliente_id, insumo_id, count(DISTINCT inspeccion_id)::int AS inspecciones FROM lineas GROUP BY cliente_id, insumo_id
      )
      SELECT g.cliente_id, g.insumo_id, g.unidad, g.cantidad::float8 AS cantidad, pi.inspecciones,
             ins.nombre_comercial AS nombre, ins.unidad_medida
        FROM (SELECT cliente_id, insumo_id, unidad, sum(cantidad) AS cantidad FROM lineas GROUP BY cliente_id, insumo_id, unidad) g
        JOIN por_insumo pi ON pi.cliente_id = g.cliente_id AND pi.insumo_id = g.insumo_id
        LEFT JOIN insumos ins ON ins.id::text = g.insumo_id
    `.execute(this.db);
    return rows.map((f) => ({
      clienteId: f.cliente_id,
      insumoId: f.insumo_id,
      unidad: f.unidad,
      cantidad: f.cantidad,
      inspecciones: f.inspecciones,
      insumo: f.nombre !== null && f.unidad_medida !== null ? { nombre: f.nombre, unidad: f.unidad_medida } : null,
    }));
  }
}
