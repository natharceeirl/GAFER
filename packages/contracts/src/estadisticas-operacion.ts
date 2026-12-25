import { z } from 'zod';
import { FechaSchema } from './comun';
import { UnidadMedidaInsumoSchema } from './catalogos';
import { PeriodoBaseSchema, validarPeriodo } from './estadisticas';
import { TipoServicioSchema } from './servicio';

/**
 * Servicios por tipo y consumo mensual de insumos del panel de control (Administrador y Supervisor).
 *
 * Fuente común: las inspecciones ejecutadas (CERRADO, ENVIADO_A_REVISION o APROBADO, como en `estadisticas.ts`) con
 * `fecha_ejecucion` dentro del período. Cada inspección va al mes (AAAA-MM) de su fecha de ejecución.
 * Filtros opcionales: cliente, sede (proyecto), técnico (participante de la inspección, `tecnicos_participantes`) y
 * tipo de servicio (el del servicio contratado de la inspección).
 *
 * Servicios por tipo:
 * - Una inspección ejecutada cuenta como un servicio del tipo de su servicio contratado (`servicios_contratados.tipo_servicio`).
 * - `totales` y cada `porMes[].porTipo` traen los 7 tipos (en 0 si no hubo); `porMes` tiene un elemento por mes del
 *   período, aunque no tenga inspecciones.
 *
 * Consumo mensual de insumos:
 * - Se calcula con los insumos congelados en el cierre de cada inspección (`snapshot_catalogos.insumos`:
 *   `cantidadUtilizada` y `unidad` registradas en campo), fechados por la ejecución del servicio. No se usa el kardex
 *   (`inventario_movimientos`): sus movimientos llevan la fecha del cierre o de la sincronización, no la del servicio,
 *   suman los ajustes de cada nuevo cierre de una inspección observada y no se pueden filtrar por técnico.
 * - La cantidad se convierte a la unidad de medida actual del insumo con las mismas reglas que el descuento de
 *   inventario (ML ↔ L y G ↔ KG; sin unidad registrada se asume la del insumo). Las líneas que no se pueden convertir
 *   (otra dimensión, unidad desconocida o insumo que ya no está en el catálogo) no suman y se cuentan en
 *   `consumosSinConvertir`. Las líneas sin cantidad registrada no se cuentan.
 * - `insumos` incluye cada insumo con algún consumo en el período, ordenado por `inspecciones` (las inspecciones que lo
 *   usaron) de mayor a menor y luego por nombre: es el orden de "los más usados", comparable entre unidades distintas.
 *   `total` y `porMes[].cantidad` están en `unidad` (3 decimales); `porMes` tiene un elemento por mes del período.
 */

const ConteoSchema = z.number().int().nonnegative();
const CantidadSchema = z.number().nonnegative();
const MesSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'El mes debe tener el formato AAAA-MM');

export const FiltroEstadisticasOperacionSchema = PeriodoBaseSchema.extend({
  clienteId: z.string().uuid().optional().describe('Solo las sedes de este cliente'),
  proyectoId: z.string().uuid().optional().describe('Solo esta sede (proyecto)'),
  tecnicoId: z.string().uuid().optional().describe('Solo las inspecciones en que participó este técnico'),
  tipoServicio: TipoServicioSchema.optional().describe('Solo las inspecciones de servicios contratados de este tipo'),
}).superRefine(validarPeriodo);
export type FiltroEstadisticasOperacion = z.infer<typeof FiltroEstadisticasOperacionSchema>;

/** Un conteo por cada tipo de servicio (los 7 de `TipoServicioSchema`). */
export const ConteoPorTipoServicioSchema = z.object({
  DSF: ConteoSchema,
  DSS: ConteoSchema,
  DRT: ConteoSchema,
  LRA: ConteoSchema,
  LTG: ConteoSchema,
  LTS: ConteoSchema,
  LAM: ConteoSchema,
});
export type ConteoPorTipoServicio = z.infer<typeof ConteoPorTipoServicioSchema>;

export const ServiciosPorTipoResponseSchema = z.object({
  desde: FechaSchema,
  hasta: FechaSchema,
  /** Inspecciones ejecutadas del período. */
  total: ConteoSchema,
  totales: ConteoPorTipoServicioSchema,
  porMes: z.array(z.object({ mes: MesSchema, total: ConteoSchema, porTipo: ConteoPorTipoServicioSchema })),
});
export type ServiciosPorTipoResponse = z.infer<typeof ServiciosPorTipoResponseSchema>;

export const ConsumoMensualInsumoSchema = z.object({
  insumoId: z.string().uuid(),
  nombre: z.string(),
  unidad: UnidadMedidaInsumoSchema,
  /** Inspecciones ejecutadas del período que lo usaron. */
  inspecciones: ConteoSchema,
  total: CantidadSchema,
  porMes: z.array(z.object({ mes: MesSchema, cantidad: CantidadSchema })),
});
export type ConsumoMensualInsumo = z.infer<typeof ConsumoMensualInsumoSchema>;

export const ConsumoInsumosResponseSchema = z.object({
  desde: FechaSchema,
  hasta: FechaSchema,
  insumos: z.array(ConsumoMensualInsumoSchema),
  /** Líneas de consumo que no se pudieron convertir a la unidad del insumo: no suman. */
  consumosSinConvertir: ConteoSchema,
});
export type ConsumoInsumosResponse = z.infer<typeof ConsumoInsumosResponseSchema>;
