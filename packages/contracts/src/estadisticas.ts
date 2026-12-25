import { z } from 'zod';
import { FechaSchema } from './comun';
import { UnidadMedidaInsumoSchema } from './catalogos';
import { TipoServicioSchema } from './servicio';

/**
 * GAF-71 — resumen de clientes y control de actividades del panel de control (Administrador y Supervisor).
 *
 * Definiciones de las métricas (las calcula el servidor):
 * - Visita ejecutada: tiene una inspección vinculada (inspecciones.visita_id) cerrada en campo, es decir en estado
 *   CERRADO, ENVIADO_A_REVISION o APROBADO. Un borrador o una inspección OBSERVADA todavía no cuentan.
 * - Visitas programadas del período: las que tienen fecha entre `desde` y `hasta` y no son posteriores a hoy (Lima):
 *   una visita futura aún no puede haberse ejecutado y no debe bajar el cumplimiento.
 * - Cumplimiento: ejecutadas / programadas en porcentaje entero; null si no hubo visitas programadas.
 * - Último servicio: la fecha de ejecución más reciente de una inspección cerrada del cliente (sin límite de período).
 * - Próxima visita: la visita más cercana desde hoy que todavía no se ejecutó.
 * - Próximo vencimiento (certificado): por cada servicio activo que requiere certificado y tiene vigencia, la última
 *   inspección cerrada del servicio más `vigencia_dias`; se muestra el más cercano de los servicios del cliente (puede
 *   estar ya vencido). Se parte de la inspección porque el documento CERTIFICADO no se puede vincular a un servicio:
 *   no tiene columna de servicio y cada inspección admite un único documento, su INFORME (migración 012).
 * - Consumos recientes: los insumos congelados al cerrar las inspecciones ejecutadas del cliente en el período, con las
 *   mismas reglas de conversión que el consumo mensual (`estadisticas-operacion.ts`); los 3 usados en más inspecciones.
 *
 * Filtros por tipo de servicio (spec §10.1 y §11): con `tipoServicio` el resumen solo considera los servicios
 * contratados de ese tipo (último servicio, próxima visita, vencimiento, cumplimiento y consumos) y solo lista los
 * clientes que tienen un servicio de ese tipo. En el control de actividades, `clienteId`, `proyectoId` y
 * `tipoServicio` acotan las visitas y las inspecciones a las del cliente, la sede o el tipo indicados.
 */

/** Un año como máximo: acota lo que recorre cada consulta. */
const DIAS_MAXIMOS_PERIODO = 366;
const DIA_MS = 86_400_000;

/** Período común de las estadísticas del panel; se valida con `validarPeriodo`. */
export const PeriodoBaseSchema = z.object({
  desde: FechaSchema.describe('Inicio del período, inclusive (AAAA-MM-DD)'),
  hasta: FechaSchema.describe('Fin del período, inclusive (AAAA-MM-DD)'),
});

export function validarPeriodo(periodo: { desde: string; hasta: string }, ctx: z.RefinementCtx) {
  if (periodo.hasta < periodo.desde) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['hasta'], message: 'La fecha final no puede ser anterior a la inicial' });
    return;
  }
  const dias = (Date.parse(`${periodo.hasta}T00:00:00Z`) - Date.parse(`${periodo.desde}T00:00:00Z`)) / DIA_MS;
  if (dias > DIAS_MAXIMOS_PERIODO) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['hasta'], message: `El período admite como máximo ${DIAS_MAXIMOS_PERIODO} días` });
  }
}

const FiltroTipoServicio = TipoServicioSchema.optional().describe('Solo los servicios contratados de este tipo');

export const ResumenClientesQuerySchema = PeriodoBaseSchema.extend({ tipoServicio: FiltroTipoServicio }).superRefine(validarPeriodo);
export type ResumenClientesQuery = z.infer<typeof ResumenClientesQuerySchema>;

export const ControlActividadesQuerySchema = PeriodoBaseSchema.extend({
  tecnicoId: z.string().uuid().optional().describe('Solo la actividad de este técnico'),
  clienteId: z.string().uuid().optional().describe('Solo las visitas e inspecciones de este cliente'),
  proyectoId: z.string().uuid().optional().describe('Solo las visitas e inspecciones de esta sede (proyecto)'),
  tipoServicio: FiltroTipoServicio,
}).superRefine(validarPeriodo);
export type ControlActividadesQuery = z.infer<typeof ControlActividadesQuerySchema>;

const ConteoSchema = z.number().int().nonnegative();
const CumplimientoSchema = z.number().int().min(0).max(100).nullable().describe('Ejecutadas / programadas en %; null sin programadas');

/** Máximo de insumos que el resumen muestra por cliente. */
export const MAX_CONSUMOS_RECIENTES = 3;

export const ConsumoRecienteSchema = z.object({
  insumoId: z.string().uuid(),
  nombre: z.string(),
  unidad: UnidadMedidaInsumoSchema,
  /** Total del período en `unidad` (3 decimales). */
  cantidad: z.number().nonnegative(),
  /** Inspecciones ejecutadas del período que lo usaron. */
  inspecciones: ConteoSchema,
});
export type ConsumoReciente = z.infer<typeof ConsumoRecienteSchema>;

export const ResumenClienteFilaSchema = z.object({
  clienteId: z.string().uuid(),
  codigoCorto: z.string(),
  razonSocial: z.string(),
  ultimoServicio: FechaSchema.nullable(),
  proximaVisita: FechaSchema.nullable(),
  proximoVencimiento: FechaSchema.nullable(),
  visitasProgramadas: ConteoSchema,
  visitasEjecutadas: ConteoSchema,
  cumplimiento: CumplimientoSchema,
  /** Insumos más usados en el período, de mayor a menor uso. */
  consumosRecientes: z.array(ConsumoRecienteSchema).max(MAX_CONSUMOS_RECIENTES),
});
export type ResumenClienteFila = z.infer<typeof ResumenClienteFilaSchema>;

export const ResumenClientesResponseSchema = z.object({
  desde: FechaSchema,
  hasta: FechaSchema,
  clientes: z.array(ResumenClienteFilaSchema),
});
export type ResumenClientesResponse = z.infer<typeof ResumenClientesResponseSchema>;

export const ActividadTecnicoSchema = z.object({
  /** null: visitas del período sin técnico titular. */
  tecnicoId: z.string().uuid().nullable(),
  tecnicoNombre: z.string().nullable(),
  visitasProgramadas: ConteoSchema,
  visitasEjecutadas: ConteoSchema,
  cumplimiento: CumplimientoSchema,
  /** Inspecciones del período en que participó, ya cerradas en campo (CERRADO, ENVIADO_A_REVISION o APROBADO). */
  inspeccionesCerradas: ConteoSchema,
  /** Inspecciones del período en que participa, todavía en BORRADOR u OBSERVADO. */
  inspeccionesAbiertas: ConteoSchema,
});
export type ActividadTecnico = z.infer<typeof ActividadTecnicoSchema>;

export const ControlActividadesResponseSchema = z.object({
  desde: FechaSchema,
  hasta: FechaSchema,
  tecnicos: z.array(ActividadTecnicoSchema),
});
export type ControlActividadesResponse = z.infer<typeof ControlActividadesResponseSchema>;

/**
 * Clientes sin servicio en 90+ días (spec §10.1), con el filtro opcional de tipo de servicio. Misma regla que la alerta
 * CLIENTE_SIN_SERVICIO (`alertas.ts`): días desde el último servicio (última inspección cerrada) o, si nunca lo recibió,
 * desde su fecha de alta. Con `tipoServicio` solo cuentan los clientes ACTIVO con un servicio ACTIVO de ese tipo, el
 * último servicio de ese tipo y, si nunca lo recibió, la fecha en que se contrató el primero de esos servicios.
 * Ordenados de más a menos días.
 */
export const ClientesSinServicioQuerySchema = z.object({ tipoServicio: FiltroTipoServicio });
export type ClientesSinServicioQuery = z.infer<typeof ClientesSinServicioQuerySchema>;

export const ClienteSinServicioSchema = z.object({
  clienteId: z.string().uuid(),
  codigoCorto: z.string(),
  razonSocial: z.string(),
  ultimoServicio: FechaSchema.nullable(),
  /** Fecha desde la que se cuentan los días: el último servicio, el alta o la contratación. */
  desde: FechaSchema,
  dias: ConteoSchema,
});
export type ClienteSinServicio = z.infer<typeof ClienteSinServicioSchema>;

export const ClientesSinServicioResponseSchema = z.object({
  hoy: FechaSchema,
  diasUmbral: z.number().int().positive(),
  tipoServicio: TipoServicioSchema.nullable(),
  clientes: z.array(ClienteSinServicioSchema),
});
export type ClientesSinServicioResponse = z.infer<typeof ClientesSinServicioResponseSchema>;
