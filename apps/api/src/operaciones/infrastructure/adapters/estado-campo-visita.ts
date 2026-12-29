import { sql } from 'kysely';
import type { EstadoCampo } from '@gafer/contracts';

/**
 * Estado de campo de la visita, DERIVADO al leer de las inspecciones vinculadas (`inspecciones.visita_id`, con su
 * índice). La columna `visitas.estado_campo` no se actualiza al cerrar la inspección, así que no es fiable sola:
 * - EN_REVISION: hay una inspección CERRADO, ENVIADO_A_REVISION o APROBADO y ninguna abierta posterior a ella.
 * - EN_CURSO: hay una inspección abierta (BORRADOR u OBSERVADO, es decir, devuelta al técnico para corregir).
 * - En otro caso, la columna (PENDIENTE; el Mapa Murino escribe EN_CURSO al registrar estaciones).
 *
 * Una única expresión para la agenda del técnico y la programación de visitas. Requiere la tabla `visitas` en la consulta.
 * El Mapa Murino la usa solo para impedir que un Técnico cambie el mapa de una visita cerrada. La condición de edición
 * de la visita y el resto del mapa leen la columna a propósito.
 */
export const ESTADO_CAMPO_DERIVADO = sql<EstadoCampo>`(
  CASE
    WHEN EXISTS (
      SELECT 1 FROM inspecciones cerrada
      WHERE cerrada.visita_id = visitas.id
        AND cerrada.estado IN ('CERRADO', 'ENVIADO_A_REVISION', 'APROBADO')
        AND NOT EXISTS (
          SELECT 1 FROM inspecciones abierta
          WHERE abierta.visita_id = visitas.id
            AND abierta.estado IN ('BORRADOR', 'OBSERVADO')
            AND abierta.created_at > cerrada.created_at
        )
    ) THEN 'EN_REVISION'
    WHEN EXISTS (
      SELECT 1 FROM inspecciones abierta
      WHERE abierta.visita_id = visitas.id AND abierta.estado IN ('BORRADOR', 'OBSERVADO')
    ) THEN 'EN_CURSO'
    ELSE visitas.estado_campo
  END
)`;
