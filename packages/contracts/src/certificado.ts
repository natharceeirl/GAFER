import { z } from 'zod';
import { FechaSchema } from './comun';
import { EstadoDocumentoSchema } from './documento';
import { TipoServicioSchema } from './servicio';

/**
 * Certificado de Saneamiento Ambiental: documento CERTIFICADO (numeración global, `CERTIFICADO-NNN-AAAA`) que se emite
 * sobre un INFORME aprobado de un servicio que requiere certificado. Un informe tiene a lo sumo un certificado.
 *
 * Se emite ya APROBADO (su informe de origen ya pasó la revisión del Supervisor) y sigue el mismo ciclo del PDF que los
 * demás documentos: PDF inmutable con huella SHA-256 y versiones si se reabre. Sus datos se congelan al emitirlo.
 */

export const TITULO_CERTIFICADO_SANEAMIENTO = 'CERTIFICADO DE SANEAMIENTO AMBIENTAL';

const DIA_MS = 86_400_000;

/**
 * "Vigente hasta" del certificado: la fecha del servicio más los días de vigencia del servicio contratado. Es la misma
 * regla con que el panel de control calcula los vencimientos (GAF-71/74).
 */
export function vigenciaCertificado(fechaServicio: string, vigenciaDias: number): string {
  if (!FechaSchema.safeParse(fechaServicio).success) throw new Error(`Fecha de servicio inválida: ${fechaServicio}`);
  if (!Number.isInteger(vigenciaDias) || vigenciaDias <= 0) throw new Error(`La vigencia debe ser un número entero de días mayor a 0: ${vigenciaDias}`);
  return new Date(Date.parse(`${fechaServicio}T00:00:00Z`) + vigenciaDias * DIA_MS).toISOString().slice(0, 10);
}

/**
 * Spec §4, §7.3 (decisión de GAFER): las fechas de emisión y de vencimiento del certificado las ingresa quien lo emite.
 * La sugerencia es hoy y hoy más los días de vigencia del servicio contratado.
 */
export function sugerenciaFechasCertificado(hoy: string, vigenciaDias: number): { fechaEmision: string; vigenteHasta: string } {
  return { fechaEmision: hoy, vigenteHasta: vigenciaCertificado(hoy, vigenciaDias) };
}

/** Body de `POST /documentos/:informeId/certificado`: las fechas que ingresa el Administrador o el Supervisor. */
export const EmitirCertificadoSchema = z
  .object({
    fechaEmision: FechaSchema,
    vigenteHasta: FechaSchema,
  })
  .refine((f) => f.vigenteHasta > f.fechaEmision, {
    path: ['vigenteHasta'],
    message: 'La fecha de vencimiento debe ser posterior a la fecha de emisión',
  });
export type EmitirCertificado = z.infer<typeof EmitirCertificadoSchema>;

export const ProductoCertificadoSchema = z.object({
  nombre: z.string().min(1),
  /** Registro sanitario DIGESA tal como quedó congelado al cierre de la inspección; vacío si no constaba. */
  registroDigesa: z.string(),
});
export type ProductoCertificado = z.infer<typeof ProductoCertificadoSchema>;

/**
 * Datos del certificado congelados al emitirlo: corregir después el servicio o el catálogo no cambia el certificado.
 * Versión 1 (certificados ya emitidos): "vigente hasta" = fecha del servicio + vigencia. Versión 2: las fechas de emisión
 * y de vencimiento las ingresó quien lo emitió (vence después de emitirse; se emite desde la fecha del servicio).
 */
export const CertificadoSaneamientoSchema = z
  .object({
    version: z.union([z.literal(1), z.literal(2)]),
    informeId: z.string().min(1),
    informeCodigo: z.string().min(1),
    inspeccionId: z.string().min(1),
    inspeccionCodigo: z.string().min(1),
    servicioId: z.string().min(1),
    /** Servicios realizados (desratización, desinsectación, desinfección...). */
    tiposServicio: z.array(TipoServicioSchema).min(1),
    /** Fecha de ejecución de la inspección. */
    fechaServicio: FechaSchema,
    fechaEmision: FechaSchema,
    vigenciaDias: z.number().int().positive(),
    vigenteHasta: FechaSchema,
    areaTratadaM2: z.number().nonnegative().nullish(),
    /** Productos aplicados (nombre y registro DIGESA), sin repetir, del snapshot congelado de la inspección. */
    productos: z.array(ProductoCertificadoSchema),
  })
  .superRefine((c, ctx) => {
    if (c.version === 2) {
      if (c.vigenteHasta <= c.fechaEmision) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['vigenteHasta'], message: 'La fecha de vencimiento debe ser posterior a la fecha de emisión' });
      }
      if (c.fechaEmision < c.fechaServicio) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fechaEmision'], message: 'La fecha de emisión no puede ser anterior a la del servicio' });
      }
      return;
    }
    let esperado: string | null = null;
    try {
      esperado = vigenciaCertificado(c.fechaServicio, c.vigenciaDias);
    } catch {
      return;
    }
    if (c.vigenteHasta !== esperado) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['vigenteHasta'],
        message: `"Vigente hasta" debe ser la fecha del servicio más ${c.vigenciaDias} días (${esperado})`,
      });
    }
  });
export type CertificadoSaneamiento = z.infer<typeof CertificadoSaneamientoSchema>;

/** Respuesta de `POST /documentos/:informeId/certificado`. */
export const CertificadoEmitidoSchema = z.object({
  id: z.string().uuid(),
  codigo: z.string().min(1),
  numeroCorrelativo: z.number().int().positive(),
  estado: EstadoDocumentoSchema,
  informeId: z.string().uuid(),
  fechaServicio: FechaSchema,
  /** Ingresada al emitir. Ausente en respuestas anteriores. */
  fechaEmision: FechaSchema.optional(),
  vigenteHasta: FechaSchema,
});
export type CertificadoEmitido = z.infer<typeof CertificadoEmitidoSchema>;

/** Campo `certificado` del detalle de un INFORME (`GET /documentos/:id`). */
export const CertificadoDeInformeSchema = z.object({
  /** El servicio inspeccionado requiere certificado. */
  requerido: z.boolean(),
  /** Hoy se puede emitir (informe aprobado, servicio con vigencia y sin certificado previo). */
  emitible: z.boolean(),
  /** Por qué no se puede emitir; `null` si se puede. */
  motivoNoEmitible: z.string().nullable(),
  emitido: z
    .object({
      id: z.string().uuid(),
      codigo: z.string().min(1),
      estado: EstadoDocumentoSchema,
      fechaEmision: FechaSchema,
      vigenteHasta: FechaSchema,
    })
    .nullable(),
  /** Fechas sugeridas para emitir (hoy y hoy + vigencia del servicio); solo si es emitible. */
  sugerencia: z.object({ fechaEmision: FechaSchema, vigenteHasta: FechaSchema }).nullable().optional(),
});
export type CertificadoDeInforme = z.infer<typeof CertificadoDeInformeSchema>;
