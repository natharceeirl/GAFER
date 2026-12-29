import { z } from 'zod';
import { CargoPersonalSchema } from './catalogos';
import { FechaSchema } from './comun';

/** Módulos sujetos a trazabilidad y registro de acciones */
export const ModuloAuditoriaSchema = z.enum([
  'MANTENIMIENTO',
  'OPERACIONES',
  'DOCUMENTOS',
  'CONFIGURACION',
  'AUTH',
  'INVENTARIO',
  'PERSONAL',
  'AUDITORIA',
]);
export type ModuloAuditoria = z.infer<typeof ModuloAuditoriaSchema>;

/** Parámetros para registrar un evento en la bitácora inmutable de auditoría */
export const EventoAuditoriaRegistroSchema = z.object({
  actorId: z.string().uuid().nullable().optional().describe('ID del personal que ejecutó la acción (si aplica)'),
  actorUsuario: z.string().min(1).describe('Nombre de usuario en mayúsculas'),
  actorRol: z.string().min(1).describe('Rol del actor al momento de la acción'),
  modulo: ModuloAuditoriaSchema.describe('Módulo funcional de la acción'),
  accion: z.string().min(1).describe('Acción ejecutada (ej. CREAR_CLIENTE, ACTUALIZAR_CATALOGO)'),
  entidad: z.string().min(1).describe('Entidad o recurso afectado (ej. cliente, insumo, configuracion)'),
  entidadId: z.string().min(1).describe('Identificador de la entidad afectada'),
  payloadAnterior: z.record(z.unknown()).nullable().optional().describe('Estado previo de la entidad o campos'),
  payloadNuevo: z.record(z.unknown()).nullable().optional().describe('Nuevo estado de la entidad o campos'),
  detalles: z.record(z.unknown()).default({}).describe('Metadatos complementarios (IP, User-Agent, contexto)'),
});
export type EventoAuditoriaRegistro = z.infer<typeof EventoAuditoriaRegistroSchema>;

/** Evento persistido con identificador único y marca de tiempo */
export const EventoAuditoriaSchema = EventoAuditoriaRegistroSchema.extend({
  id: z.string().uuid().describe('ID único del evento de auditoría'),
  createdAt: z.string().datetime().describe('Timestamp ISO de registro inmutable'),
});
export type EventoAuditoria = z.infer<typeof EventoAuditoriaSchema>;

/** Filtros comunes de la bitácora (consulta y exportación). Las fechas se interpretan en hora de Lima. */
const FiltrosAuditoriaBaseSchema = z.object({
  modulo: ModuloAuditoriaSchema.optional().describe('Filtrar por módulo funcional (MANTENIMIENTO, OPERACIONES, etc.)'),
  accion: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .transform((valor) => valor.toUpperCase())
    .optional()
    .describe('Filtrar por acción exacta (ej. TRANSICION, DESCARGAR_PDF, ACTUALIZAR_CLIENTE)'),
  entidad: z.string().trim().min(1).max(50).optional().describe('Filtrar por tipo de entidad afectada (ej. cliente, insumo, configuracion)'),
  entidadId: z.string().trim().min(1).max(100).optional().describe('Filtrar por ID de la entidad afectada'),
  actorUsuario: z.string().trim().min(1).max(50).optional().describe('Filtrar por nombre de usuario del actor'),
  actorRol: CargoPersonalSchema.optional().describe('Filtrar por rol del actor al momento de la acción'),
  texto: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Texto libre: busca en usuario, acción, entidad, ID y en los valores anterior, nuevo y detalles'),
  desde: FechaSchema.optional().describe('Fecha inicial de búsqueda (AAAA-MM-DD, incluida)'),
  hasta: FechaSchema.optional().describe('Fecha final de búsqueda (AAAA-MM-DD, incluida)'),
});

const PaginacionAuditoriaSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20).describe('Cantidad máxima de eventos por página'),
  offset: z.coerce.number().int().min(0).default(0).describe('Desplazamiento para paginación'),
});

function rangoDeFechasValido(filtros: { desde?: string; hasta?: string }, ctx: z.RefinementCtx): void {
  if (filtros.desde && filtros.hasta && filtros.desde > filtros.hasta) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['hasta'], message: 'La fecha final no puede ser anterior a la inicial' });
  }
}

/** Filtros de consulta para la bitácora de auditoría (exclusivo Administrador - Decisión C6) */
export const ConsultaAuditoriaFiltrosSchema = FiltrosAuditoriaBaseSchema.merge(PaginacionAuditoriaSchema).superRefine(
  rangoDeFechasValido,
);
export type ConsultaAuditoriaFiltros = z.infer<typeof ConsultaAuditoriaFiltrosSchema>;

/** Máximo de eventos que entrega una exportación; con más, hay que acotar los filtros (GAF-75). */
export const LIMITE_EXPORTACION_AUDITORIA = 50_000;

/** Filtros de la exportación CSV: los mismos de la consulta, sin paginación (se descarta `limit`/`offset`). */
export const ExportacionAuditoriaFiltrosSchema = FiltrosAuditoriaBaseSchema.superRefine(rangoDeFechasValido);
export type ExportacionAuditoriaFiltros = z.infer<typeof ExportacionAuditoriaFiltrosSchema>;

/**
 * Evento tal como lo devuelve la consulta. El módulo es texto libre porque hay eventos históricos
 * registrados con valores fuera del catálogo actual (p. ej. `operaciones` en minúsculas).
 */
export const EventoAuditoriaListadoSchema = z.object({
  id: z.string().uuid(),
  actorId: z.string().nullable(),
  actorUsuario: z.string(),
  actorRol: z.string(),
  modulo: z.string(),
  accion: z.string(),
  entidad: z.string(),
  entidadId: z.string(),
  /** Nombre legible de la entidad (cliente, insumo, código del documento…); `null` si ya no existe o no tiene nombre. */
  entidadNombre: z.string().nullable().optional(),
  payloadAnterior: z.record(z.unknown()).nullable(),
  payloadNuevo: z.record(z.unknown()).nullable(),
  detalles: z.record(z.unknown()),
  createdAt: z.string().datetime(),
});
export type EventoAuditoriaListado = z.infer<typeof EventoAuditoriaListadoSchema>;

export const PaginaEventosAuditoriaSchema = z.object({
  total: z.number().int().min(0),
  limit: z.number().int().min(1),
  offset: z.number().int().min(0),
  items: z.array(EventoAuditoriaListadoSchema),
});
export type PaginaEventosAuditoria = z.infer<typeof PaginaEventosAuditoriaSchema>;
