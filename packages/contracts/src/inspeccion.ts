import { z } from 'zod';
import { FechaSchema, HoraSchema } from './comun';
import type { TipoDispositivo } from './estacion';

/** Spec §13 — ciclo de la inspección. ENVIADO pertenece solo al documento (ver `EstadoDocumentoSchema`). */
export const EstadoInspeccionSchema = z.enum(['BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO']);
export type EstadoInspeccion = z.infer<typeof EstadoInspeccionSchema>;

/** Spec Mapas §5.1 — porcentaje de cebo consumido, en pasos de 25. */
export const PorcentajeConsumoSchema = z.union([z.literal(0), z.literal(25), z.literal(50), z.literal(75), z.literal(100)]);
export type PorcentajeConsumo = z.infer<typeof PorcentajeConsumoSchema>;

export const EstadoFisicoEstacionSchema = z.enum(['BUENAS_CONDICIONES', 'MALAS_CONDICIONES']);
export type EstadoFisicoEstacion = z.infer<typeof EstadoFisicoEstacionSchema>;

/** Estado que el técnico marca para cada estación en la planilla del acta DRT. */
export const EstadoEstacionPlanillaSchema = z.enum([
  'SIN_ACTIVIDAD', // Intacta
  'CON_CONSUMO', // Cebo consumido o trampa con captura
  'SIN_ACCESO', // Obstruida, cerrada con candado o inaccesible (pedido por GAFER)
  'EXTRAVIADA', // Punto desaparecido o destruido (pedido por GAFER)
]);
export type EstadoEstacionPlanilla = z.infer<typeof EstadoEstacionPlanillaSchema>;

/**
 * Spec Mapas §5.1 — lo que se registra de una estación en cada inspección.
 * Con consumo se suma la cantidad de reposición; sin consumo, la cantidad repuesta y el estado físico.
 * GAF-102: el cebo (tipo, gramos, lote y vencimiento) es opcional en el esquema porque una trampa no lo lleva; para el
 * cebo raticida lo exige `faltantesCeboDe`. En una trampa, `tipoCebo` es el atrayente, si lo tiene.
 */
export const InspeccionRegistradaSchema = z.object({
  fecha: FechaSchema,
  tipoCebo: z.string().min(1).optional(),
  cantidadGramos: z.number().nonnegative().optional(),
  lote: z.string().min(1).optional(),
  vencimiento: FechaSchema.optional(),
  huboConsumo: z.boolean(),
  porcentajeConsumo: PorcentajeConsumoSchema.optional(),
  cantidadReposicion: z.number().nonnegative().optional(),
  estadoFisico: EstadoFisicoEstacionSchema.optional(),
  /** Spec §5.1 — causa de las malas condiciones (agua, polvo, calor...), texto del catálogo congelado al registrar. */
  causaEstadoFisico: z.string().trim().min(1).optional(),
  cantidadRepuesta: z.number().nonnegative().optional(),
  /** Lo que el técnico anotó de la estación en esa inspección (§5.6). */
  observaciones: z.string().trim().min(1, 'Las observaciones no pueden estar vacías').optional(),
  /**
   * GAF-102: estado marcado en la planilla DRT (sin acceso o extraviada = sin inspección). Falta en las inspecciones
   * registradas antes; con él se deriva el estado de la estación en la visita (`estadoVisitaDe`).
   */
  estadoEstacion: EstadoEstacionPlanillaSchema.optional(),
});
export type InspeccionRegistrada = z.infer<typeof InspeccionRegistradaSchema>;

/** Datos del cebo que exige una estación de cebo raticida en cada inspección, en este orden. */
export const CAMPOS_CEBO_RATICIDA = ['tipoCebo', 'cantidadGramos', 'lote', 'vencimiento'] as const;
export type CampoCeboRaticida = (typeof CAMPOS_CEBO_RATICIDA)[number];

/**
 * GAF-102 — datos del cebo que le faltan a la inspección de una estación según su tipo de dispositivo. Solo el cebo
 * raticida los exige; una trampa (goma, golpe, captura o sin especificar) no lleva cebo: su atrayente es opcional y su
 * actividad es la captura (`huboConsumo`).
 */
export function faltantesCeboDe(
  tipo: TipoDispositivo,
  inspeccion: Partial<Pick<InspeccionRegistrada, CampoCeboRaticida | 'estadoEstacion'>>,
): CampoCeboRaticida[] {
  if (tipo !== 'CEBO_RATICIDA') return [];
  // Sin acceso o extraviada: nadie vio el cebo, así que no se exige declararlo.
  if (inspeccion.estadoEstacion === 'SIN_ACCESO' || inspeccion.estadoEstacion === 'EXTRAVIADA') return [];
  return CAMPOS_CEBO_RATICIDA.filter((campo) => inspeccion[campo] === undefined);
}

export const TecnicoParticipanteSchema = z.object({
  id: z.string().uuid(),
  nombre: z.string().min(1),
});
export type TecnicoParticipante = z.infer<typeof TecnicoParticipanteSchema>;

/**
 * GAF-48 — por qué el Supervisor devolvió la inspección al técnico: la última observación de su informe. La lleva la
 * inspección mientras está OBSERVADO (corrigiéndose); en cualquier otro estado es `null`.
 */
export const ObservacionInspeccionSchema = z.object({
  motivo: z.string().min(1),
  /** ISO 8601 con hora. */
  fecha: z.string().datetime({ offset: true }),
  autor: z.object({ usuario: z.string().min(1), rol: z.string().min(1) }),
  documentoId: z.string().uuid(),
  /** `null`: el informe aún no se aprobó, así que no tiene número (spec §2). */
  documentoCodigo: z.string().min(1).nullable(),
});
export type ObservacionInspeccion = z.infer<typeof ObservacionInspeccionSchema>;

export const InspeccionSchema = z.object({
  id: z.string().uuid(),
  servicioId: z.string().uuid(),
  /** Visita programada a la que pertenece la inspección; `null` si se abrió sin visita. */
  visitaId: z.string().uuid().nullish(),
  codigoInspeccion: z.string().min(1),
  estado: EstadoInspeccionSchema,
  versionSync: z.number().int().min(1),
  fechaEjecucion: FechaSchema,
  horaInicio: HoraSchema.nullish(),
  horaFin: HoraSchema.nullish(),
  tecnicosParticipantes: z.array(TecnicoParticipanteSchema),
  /** Foto inmutable de catálogos e insumos al cerrar la inspección (Spec §13). */
  snapshotCatalogos: z.record(z.unknown()),
  /** GAF-48: motivo de la devolución mientras la inspección está OBSERVADO; `null` en otro estado. */
  observacion: ObservacionInspeccionSchema.nullish(),
});
export type Inspeccion =z.infer<typeof InspeccionSchema>;

/** Insumo aplicado, tal como se declara al cerrar la inspección. */
export const ConsumoInsumoSchema = z.object({
  insumoId: z.string().uuid().describe('ID del insumo químico en catálogo'),
  dosisAplicada: z.string().min(1).describe('Dosis real aplicada en campo'),
  lote: z.string().min(1).describe('Número de lote del fabricante'),
  cantidadUtilizada: z.number().min(0.01).describe('Cantidad consumida'),
  vencimiento: FechaSchema.optional().describe('Vencimiento del lote aplicado (AAAA-MM-DD)'),
  unidad: z.string().trim().min(1).optional().describe('Unidad de la cantidad registrada en campo (g, ml, L...)'),
  zonas: z.string().trim().min(1).optional().describe('Zonas tratadas con el insumo'),
});
export type ConsumoInsumo = z.infer<typeof ConsumoInsumoSchema>;

/** Rol del integrante en el servicio (requisito 17). */
export const RolPersonalCierreSchema = z.enum(['OPERADOR_TECNICO', 'SUPERVISOR_CAMPO', 'SUPERVISOR']);
export type RolPersonalCierre = z.infer<typeof RolPersonalCierreSchema>;

/** Integrante del personal tal como se registró en campo: el servidor lo congela en el snapshot del cierre. */
export const PersonalCierreSchema = z.object({
  nombre: z.string().trim().min(1).max(200),
  cargo: z.string().trim().max(100),
  dni: z.string().regex(/^\d{8}$/, 'El DNI debe tener 8 dígitos').optional(),
  rol: RolPersonalCierreSchema,
});
export type PersonalCierre = z.infer<typeof PersonalCierreSchema>;

export const CerrarInspeccionSchema = z.object({
  consumos: z.array(ConsumoInsumoSchema).optional().describe('Insumos químicos aplicados durante la inspección'),
  equiposIds: z.array(z.string().uuid()).optional().describe('IDs de equipos utilizados en campo'),
  personalIds: z.array(z.string().uuid()).optional().describe('IDs del personal técnico participante'),
  personalDetalle: z
    .array(PersonalCierreSchema)
    .max(30)
    .optional()
    .describe('Personal registrado en campo (nombre, cargo, DNI y rol); se congela si no se envían personalIds'),
  sinAplicacion: z
    .boolean()
    .optional()
    .describe('D2b: la visita se cerró sin aplicar productos (p. ej. monitoreo sin consumo); no lleva consumos'),
}).refine((d) => !(d.sinAplicacion && (d.consumos?.length ?? 0) > 0), {
  path: ['sinAplicacion'],
  message: 'Una visita sin aplicación no lleva consumos de insumos',
});
export type CerrarInspeccion = z.infer<typeof CerrarInspeccionSchema>;

/** Apertura de una inspección en borrador para un servicio contratado. */
export const CrearInspeccionSchema = z.object({
  servicioId: z.string().uuid().describe('ID del servicio contratado'),
  visitaId: z
    .string()
    .uuid()
    .optional()
    .describe('Visita programada que se atiende (debe ser del mismo servicio). Vincula la inspección a esa visita.'),
});
export type CrearInspeccion = z.infer<typeof CrearInspeccionSchema>;

/** Solicitud de corrección enviada por el técnico a supervisión para un servicio cerrado (GAF-104). */
export const SolicitudCorreccionSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(5, 'El motivo de la corrección debe contener al menos 5 caracteres descriptivos')
    .max(500, 'El motivo no puede exceder los 500 caracteres'),
});
export type SolicitudCorreccion = z.infer<typeof SolicitudCorreccionSchema>;

/** Resumen de servicio/inspección para la vista de solo lectura del técnico (GAF-104). */
export const ResumenServicioTecnicoSchema = z.object({
  id: z.string().uuid(),
  servicioId: z.string().uuid(),
  codigoInspeccion: z.string().min(1),
  estado: EstadoInspeccionSchema,
  versionSync: z.number().int().min(1),
  fechaEjecucion: FechaSchema,
  horaInicio: HoraSchema.nullish(),
  horaFin: HoraSchema.nullish(),
  tecnicosParticipantes: z.array(TecnicoParticipanteSchema),
  puedeSolicitarCorreccion: z.boolean(),
  clienteRazonSocial: z.string().optional(),
  sedeNombre: z.string().optional(),
  servicioTipo: z.string().optional(),
  snapshotCatalogos: z.record(z.unknown()).optional(),
  /** GAF-48: motivo de la devolución mientras la inspección está OBSERVADO; `null` en otro estado. */
  observacion: ObservacionInspeccionSchema.nullish(),
});
export type ResumenServicioTecnico = z.infer<typeof ResumenServicioTecnicoSchema>;
