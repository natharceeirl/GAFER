import { z } from 'zod';
import { FechaSchema } from './comun';
import { EstadoDocumentoSchema } from './documento';
import { TipoServicioSchema, type TipoServicio } from './servicio';

/**
 * Expediente digital acumulativo del cliente (spec §1 y §3), para Administración y Supervisión.
 *
 * Historial de servicios:
 * - Todas las inspecciones ejecutadas del cliente (CERRADO, ENVIADO_A_REVISION o APROBADO), sin límite de fechas:
 *   el expediente es acumulativo. Se pagina con `limit` y `offset`.
 * - `orden=fecha`: de la fecha de servicio más reciente a la más antigua. `orden=servicio`: agrupado por servicio
 *   realizado (tipo de servicio en orden alfabético) y, dentro de cada tipo, del más reciente al más antiguo.
 * - Filtros opcionales: proyecto (sede) y tipo de servicio.
 *
 * Carpeta de PDF:
 * - Los documentos del cliente con PDF definitivo (APROBADO o ENVIADO), con la ruta CLIENTE / PROYECTO (sede) / SERVICIO / AÑO.
 * - El servicio sale de la inspección del INFORME, del servicio certificado del CERTIFICADO o de la visita del REPORTE.
 */

const ESTADOS_EJECUTADA = ['CERRADO', 'ENVIADO_A_REVISION', 'APROBADO'] as const;

export const OrdenHistorialSchema = z.enum(['fecha', 'servicio']);
export type OrdenHistorial = z.infer<typeof OrdenHistorialSchema>;

export const HistorialServiciosQuerySchema = z.object({
  orden: OrdenHistorialSchema.default('fecha').describe('fecha: más reciente primero; servicio: por tipo de servicio y luego fecha'),
  limit: z.coerce.number().int().min(1).max(100).default(20).describe('Servicios por página (1 a 100)'),
  offset: z.coerce.number().int().min(0).default(0).describe('Servicios que se saltan'),
  proyectoId: z.string().uuid().optional().describe('Solo los servicios de esta sede (proyecto)'),
  tipoServicio: TipoServicioSchema.optional().describe('Solo los servicios de este tipo'),
});
export type HistorialServiciosQuery = z.infer<typeof HistorialServiciosQuerySchema>;

export const ServicioHistorialSchema = z.object({
  inspeccionId: z.string().uuid(),
  codigoInspeccion: z.string(),
  fecha: FechaSchema,
  tipoServicio: TipoServicioSchema,
  proyectoId: z.string().uuid(),
  proyectoNombre: z.string(),
  /** Nombres de los técnicos que participaron. */
  tecnicos: z.array(z.string()),
  estado: z.enum(ESTADOS_EJECUTADA),
  /** INFORME de la inspección, si se emitió; su código es null hasta que se aprueba. */
  documentoId: z.string().uuid().nullable(),
  documentoCodigo: z.string().nullable(),
});
export type ServicioHistorial = z.infer<typeof ServicioHistorialSchema>;

export const HistorialServiciosResponseSchema = z.object({
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  orden: OrdenHistorialSchema,
  items: z.array(ServicioHistorialSchema),
});
export type HistorialServiciosResponse = z.infer<typeof HistorialServiciosResponseSchema>;

export const TipoDocumentoCarpetaSchema = z.enum(['INFORME', 'REPORTE', 'CERTIFICADO']);

export const DocumentoCarpetaSchema = z.object({
  documentoId: z.string().uuid(),
  codigo: z.string(),
  tipo: TipoDocumentoCarpetaSchema,
  estado: EstadoDocumentoSchema.extract(['APROBADO', 'ENVIADO']),
  fecha: FechaSchema,
  proyectoNombre: z.string().nullable(),
  tipoServicio: TipoServicioSchema.nullable(),
  /** CLIENTE / PROYECTO (sede) / SERVICIO / AÑO (`rutaCarpetaDocumento`). */
  ruta: z.string(),
});
export type DocumentoCarpeta = z.infer<typeof DocumentoCarpetaSchema>;

export const CarpetaClienteResponseSchema = z.object({
  clienteId: z.string().uuid(),
  codigoCorto: z.string(),
  documentos: z.array(DocumentoCarpetaSchema),
});
export type CarpetaClienteResponse = z.infer<typeof CarpetaClienteResponseSchema>;

/** Ruta de la carpeta de PDF (spec §3): CLIENTE / PROYECTO (sede) / SERVICIO / AÑO. */
export function rutaCarpetaDocumento(doc: { cliente: string; proyecto: string | null; tipoServicio: TipoServicio | null; fecha: string }): string {
  return [doc.cliente, doc.proyecto ?? 'Sin sede', doc.tipoServicio ?? 'Sin servicio', doc.fecha.slice(0, 4)].join(' / ');
}
