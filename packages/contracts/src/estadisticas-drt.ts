import { z } from 'zod';
import { FechaSchema } from './comun';
import { EspecieRoedorDrtSchema } from './drt';
import { PeriodoBaseSchema, validarPeriodo } from './estadisticas';

/**
 * GAF-106 — estadísticas DRT (control de roedores) del panel de control, con los gráficos de las planillas de GAFER.
 *
 * Fuente: el acta DRT sincronizada desde la app (`ActaServicioDrt`), es decir el último registro REGISTRO_SERVICIO_DRT
 * de cada inspección en `inspecciones_auditoria` (el mismo que lee el informe PDF). Su planilla de estaciones tiene,
 * por estación y visita, el estado, los gramos y el plano: todo lo que piden los gráficos. El Mapa Murino no se usa
 * porque no distingue estaciones sin acceso ni extraviadas. Solo cuentan las inspecciones ejecutadas (CERRADO,
 * ENVIADO_A_REVISION o APROBADO, como en `estadisticas.ts`) con `fecha_ejecucion` dentro del período.
 *
 * Definiciones (por inspección; cada agregado suma las inspecciones que abarca):
 * - Puntos de control: estaciones de la planilla que no se retiraron en la visita (`retirada` distinto de true).
 * - Sin movimiento / con consumo / sin acceso / extraviadas: puntos de control con estado SIN_ACTIVIDAD, CON_CONSUMO,
 *   SIN_ACCESO o EXTRAVIADA.
 * - Trampas activadas: `trampasActivadas` del acta.
 * - Roedores: el acta registra las especies detectadas, no un conteo de individuos. `especiesDetectadas` las lista por
 *   inspección e `inspeccionesConRoedores` cuenta las inspecciones con al menos una especie.
 * - Cebo colocado (g): suma de `cantidadGramos` de los puntos de control (el cebo que tiene la estación en la visita).
 * - Cebo consumido (g): suma de `consumoGramos`.
 * - Cebo repuesto (g): suma de `cantidadReposicion` (o `repuestoGramos` si falta), como lo muestra la app.
 * - Área: el nombre del plano del Mapa Murino donde está la estación (`planoId` de la planilla). Una estación sin plano
 *   va en el área null ("Sin área").
 *
 * Gráficos:
 * - Situación actual: la última inspección ejecutada del período de cada sede (proyecto), sumadas.
 * - Últimas 5 inspecciones: las 5 más recientes del período, de la más antigua a la más reciente.
 * - Resumen mensual y consumo mensual de cebo: un elemento por mes del período (AAAA-MM), aunque no tenga inspecciones.
 * - Por área: todas las inspecciones del período, agrupadas por área (las áreas en orden alfabético; "Sin área" al final).
 *
 * Filtro de área: solo cuentan las estaciones de esa área y las inspecciones que tienen alguna. Como el acta no divide
 * por área las trampas activadas ni las especies, `trampasActivadas` e `inspeccionesConRoedores` son null con el filtro.
 */

const ConteoSchema = z.number().int().nonnegative();
const GramosSchema = z.number().nonnegative();
const MesSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'El mes debe tener el formato AAAA-MM');
/** null cuando se filtra por área: el acta no divide estas métricas por área. */
const ConteoDelActaSchema = ConteoSchema.nullable();

export const EstadisticasDrtQuerySchema = PeriodoBaseSchema.extend({
  clienteId: z.string().uuid().optional().describe('Solo las sedes de este cliente'),
  proyectoId: z.string().uuid().optional().describe('Solo esta sede (proyecto)'),
  area: z.string().trim().min(1, 'Indique el área').max(100).optional().describe('Solo las estaciones de esta área (nombre del plano)'),
}).superRefine(validarPeriodo);
export type EstadisticasDrtQuery = z.infer<typeof EstadisticasDrtQuerySchema>;

export const ConteoEstacionesDrtSchema = z.object({
  puntosControl: ConteoSchema,
  sinMovimiento: ConteoSchema,
  conConsumo: ConteoSchema,
  sinAcceso: ConteoSchema,
  extraviadas: ConteoSchema,
});
export type ConteoEstacionesDrt = z.infer<typeof ConteoEstacionesDrtSchema>;

export const CeboDrtSchema = z.object({
  ceboColocadoGramos: GramosSchema,
  ceboConsumidoGramos: GramosSchema,
  ceboRepuestoGramos: GramosSchema,
});
export type CeboDrt = z.infer<typeof CeboDrtSchema>;

export const SituacionActualDrtSchema = ConteoEstacionesDrtSchema.extend({
  /** Inspecciones sumadas: una por sede, la última del período. */
  inspecciones: ConteoSchema,
  trampasActivadas: ConteoDelActaSchema,
});
export type SituacionActualDrt = z.infer<typeof SituacionActualDrtSchema>;

export const InspeccionDrtSchema = ConteoEstacionesDrtSchema.merge(CeboDrtSchema).extend({
  inspeccionId: z.string().uuid(),
  codigoInspeccion: z.string(),
  fecha: FechaSchema,
  proyectoId: z.string().uuid(),
  proyectoNombre: z.string(),
  clienteCodigoCorto: z.string(),
  trampasActivadas: ConteoDelActaSchema,
  especiesDetectadas: z.array(EspecieRoedorDrtSchema),
});
export type InspeccionDrt = z.infer<typeof InspeccionDrtSchema>;

export const ResumenMensualDrtSchema = ConteoEstacionesDrtSchema.extend({
  mes: MesSchema,
  inspecciones: ConteoSchema,
  trampasActivadas: ConteoDelActaSchema,
  inspeccionesConRoedores: ConteoDelActaSchema,
});
export type ResumenMensualDrt = z.infer<typeof ResumenMensualDrtSchema>;

export const ConsumoMensualCeboDrtSchema = CeboDrtSchema.extend({ mes: MesSchema });
export type ConsumoMensualCeboDrt = z.infer<typeof ConsumoMensualCeboDrtSchema>;

export const AreaDrtSchema = ConteoEstacionesDrtSchema.extend({
  /** Nombre del plano; null: estaciones sin plano. */
  area: z.string().nullable(),
  ceboConsumidoGramos: GramosSchema,
});
export type AreaDrt = z.infer<typeof AreaDrtSchema>;

export const EstadisticasDrtResponseSchema = z.object({
  desde: FechaSchema,
  hasta: FechaSchema,
  situacionActual: SituacionActualDrtSchema,
  ultimasInspecciones: z.array(InspeccionDrtSchema).max(5),
  resumenMensual: z.array(ResumenMensualDrtSchema),
  consumoMensualCebo: z.array(ConsumoMensualCeboDrtSchema),
  porArea: z.array(AreaDrtSchema),
  /** Áreas con estaciones en el período (sin aplicar el filtro de área), para elegir el filtro. */
  areasDisponibles: z.array(z.string()),
});
export type EstadisticasDrtResponse = z.infer<typeof EstadisticasDrtResponseSchema>;
