import { Injectable } from '@nestjs/common';
import { Kysely, sql } from 'kysely';
import type { TipoServicio, UnidadMedidaInsumo } from '@gafer/contracts';
import { GaferDatabase } from '../../../database/types';
import { InspeccionPorTipo, LineaConsumoCliente } from '../../domain/estadisticas-operacion';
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
}
