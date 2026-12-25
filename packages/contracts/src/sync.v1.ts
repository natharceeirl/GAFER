import { z } from 'zod';
import { ColorAuraSchema, ColorIconoSchema, TipoDispositivoElegibleSchema, TipoEstacionSchema } from './estacion';
import { PorcentajeConsumoSchema, EstadoEstacionPlanillaSchema, EstadoFisicoEstacionSchema } from './inspeccion';
import { FechaSchema } from './comun';
import { PosicionEnImagenSchema, PuntoSchema } from './mapa';

export const TipoOperacionSyncSchema = z.enum([
  'REGISTRO_ESTACION',
  'ACTUALIZACION_ESTACION',
  'REGISTRO_OBSERVACIONES',
  'REGISTRO_SERVICIO_DRT',
  'REGISTRO_SERVICIO_CAMPO',
  'REGISTRO_ARCHIVO',
]);
export type TipoOperacionSync = z.infer<typeof TipoOperacionSyncSchema>;

export const PayloadArchivoSyncSchema = z.object({
  fileId: z.string().uuid(),
  fileType: z.enum(['PHOTO', 'SIGNATURE', 'PLAN']),
  localPathRelative: z.string().min(1),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i, 'SHA-256 inválido'),
  sizeBytes: z.number().int().positive(),
  mimeType: z.string().min(1),
  pinned: z.boolean().default(false),
  capturedAt: z.string().datetime(),
});
export type PayloadArchivoSync = z.infer<typeof PayloadArchivoSyncSchema>;

/**
 * Lo que el técnico registra de una estación. El servidor lo lleva también al Mapa Murino (GAF-62):
 * - `planoId` y `posicion` ubican la estación en el plano. Si faltan, el servidor usa la posición que la estación
 *   ya tiene en el plano; una estación nueva sin posición deja el mapa de la visita pendiente (no se inventa).
 * - `tipoDispositivo` (GAF-102) o, en las apps anteriores, `tipoEstacion`, es obligatorio solo al instalar una estación
 *   nueva en el mapa. En las demás visitas, sin él se conserva el tipo que la estación ya tenía.
 * - `estadoEstacion` (GAF-102) es el estado de la planilla: decide el estado de la estación en la leyenda del mapa.
 * - `retirada: true` declara que la estación se retiró en esta visita. Una estación que no se envía NO se retira:
 *   el mapa de la visita queda pendiente hasta que lleguen todas las estaciones del plano.
 * - `colorIcono` y `colorAura` los calcula el servidor; los que envíe el dispositivo no se usan en el mapa.
 * - `posicionEnImagen` (0 a 1) es donde el técnico ubicó la estación sobre la imagen vigente del plano. El servidor la
 *   guarda como ubicación sobre esa imagen y, si falta `posicion`, la deriva (x·1000, y·1000) para la visita.
 */
export const PayloadEstacionSyncSchema = z.object({
  estacionId: z.string().uuid().optional(),
  numeroEstacion: z.number().int().positive(),
  huboConsumo: z.boolean().optional(),
  porcentajeConsumo: PorcentajeConsumoSchema.optional(),
  cantidadGramos: z.number().nonnegative().optional(),
  consumoGramos: z.number().nonnegative().optional(),
  cantidadReposicion: z.number().nonnegative().optional(),
  tipoCebo: z.string().optional(),
  lote: z.string().optional(),
  vencimiento: FechaSchema.optional(),
  estadoFisico: EstadoFisicoEstacionSchema.optional(),
  causaEstadoFisico: z
    .string()
    .optional()
    .describe('Causa de las malas condiciones (texto del catálogo "Causas de malas condiciones"); las apps anteriores no la envían'),
  esInstalacion: z.boolean().optional(),
  colorIcono: ColorIconoSchema.optional(),
  colorAura: ColorAuraSchema.optional(),
  observaciones: z.string().optional(),
  planoId: z.string().uuid().optional().describe('Plano del proyecto donde está la estación (Mapa Murino)'),
  posicion: PuntoSchema.optional().describe('Dónde queda la estación en el plano'),
  tipoEstacion: TipoEstacionSchema.optional().describe(
    'Forma anterior a GAF-102 (círculo o cuadrado). Al instalar una estación nueva se exige este campo o tipoDispositivo',
  ),
  tipoDispositivo: TipoDispositivoElegibleSchema.optional().describe(
    'GAF-102: tipo de dispositivo elegido por el técnico. Prevalece sobre tipoEstacion; sin ninguno, se conserva el tipo que la estación ya tenía',
  ),
  estadoEstacion: EstadoEstacionPlanillaSchema.optional().describe(
    'GAF-102: estado marcado en la planilla (SIN_ACCESO o EXTRAVIADA = sin inspección en la leyenda del mapa)',
  ),
  retirada: z.boolean().optional().describe('La estación se retiró en esta visita'),
  posicionEnImagen: PosicionEnImagenSchema.optional().describe('Dónde la ubicó el técnico sobre la imagen vigente del plano (0 a 1)'),
});
export type PayloadEstacionSync = z.infer<typeof PayloadEstacionSyncSchema>;

export const OperacionSyncSchema = z.object({
  operationId: z.string().uuid().describe('ID único de la operación, generado en el dispositivo (idempotencia)'),
  tipo: TipoOperacionSyncSchema.describe('Tipo de operación de campo'),
  agregadoId: z.string().uuid().describe('ID de la inspección a la que pertenece la operación'),
  actorId: z.string().uuid().describe('ID del personal técnico que la realizó'),
  clienteTimestamp: z.string().datetime().describe('Marca de tiempo ISO del dispositivo al registrar la operación'),
  payload: z.record(z.unknown()).describe('Datos de la operación; su forma depende del tipo'),
});
export type OperacionSync = z.infer<typeof OperacionSyncSchema>;

export const LoteSyncRequestSchema = z.object({
  inspeccionId: z.string().uuid().describe('ID de la inspección que se sincroniza'),
  operaciones: z.array(OperacionSyncSchema).min(1).describe('Operaciones pendientes, en el orden en que se registraron'),
});
export type LoteSyncRequest = z.infer<typeof LoteSyncRequestSchema>;

export const EstadoOperacionSyncSchema = z.enum([
  'PROCESADA',
  'IDEMPOTENTE_IGNORADA',
  'CONFLICTO_RESUELTO',
  'RECHAZADA',
]);
export type EstadoOperacionSync = z.infer<typeof EstadoOperacionSyncSchema>;

export const ConflictoSyncSchema = z.object({
  operationId: z.string().uuid(),
  motivo: z.string(),
  valorDesplazado: z.unknown().optional(),
});
export type ConflictoSync = z.infer<typeof ConflictoSyncSchema>;

/**
 * Cómo quedó el Mapa Murino de la visita tras aceptar el lote (GAF-62). El lote se acepta aunque el mapa quede
 * pendiente: lo sincronizado se conserva y el mapa se vuelve a calcular con cada lote nuevo.
 * - ACTUALIZADO: las estaciones ya figuran en el mapa de la visita (`planos` dice en cuáles).
 * - PENDIENTE: no se pudo llevar al mapa todavía; `motivos` explica por qué.
 * - SIN_ESTACIONES: la inspección aún no tiene operaciones de estación.
 */
export const EstadoMapaSyncSchema = z.object({
  estado: z.enum(['ACTUALIZADO', 'PENDIENTE', 'SIN_ESTACIONES']),
  visitaId: z.string().uuid().nullable(),
  planos: z.array(z.string().uuid()),
  motivos: z.array(z.string()),
});
export type EstadoMapaSync = z.infer<typeof EstadoMapaSyncSchema>;

export const LoteSyncResponseSchema = z.object({
  inspeccionId: z.string().uuid(),
  procesadas: z.array(z.string().uuid()),
  omitidasIdempotentes: z.array(z.string().uuid()),
  conflictos: z.array(ConflictoSyncSchema),
  serverReceivedAt: z.string().datetime(),
  mapa: EstadoMapaSyncSchema.optional(),
});
export type LoteSyncResponse = z.infer<typeof LoteSyncResponseSchema>;
