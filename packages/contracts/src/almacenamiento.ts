import { z } from 'zod';

export const PREFIJO_RESOLUCION_SANITARIA_PDF = 'empresa/resolucion-sanitaria/';
export const TAMANO_MAXIMO_PDF_MANTENIMIENTO = 10 * 1024 * 1024;

/** Solicitud de una URL prefirmada para subir un archivo (ficha técnica, hoja MSDS) al almacenamiento S3. */
export const GenerarUploadUrlSchema = z.object({
  key: z.string().min(1).describe('Clave de destino en MinIO S3'),
  contentType: z.string().optional().describe('Tipo de contenido del archivo (MIME)'),
});
export type GenerarUploadUrl = z.infer<typeof GenerarUploadUrlSchema>;

/** Solicitud de una URL prefirmada para descargar un archivo del almacenamiento S3. */
export const GenerarDownloadUrlSchema = z.object({
  key: z.string().min(1).describe('Clave del archivo en MinIO S3'),
});
export type GenerarDownloadUrl = z.infer<typeof GenerarDownloadUrlSchema>;

/**
 * Clave de una evidencia de campo en el almacenamiento: `inspections/INS_<id de la inspección del servidor>/
 * photos|signatures/<archivo>.jpg|jpeg|png`, sin saltos de carpeta. Es la única clave que un técnico puede pedir.
 */
const CLAVE_EVIDENCIA =
  /^inspections\/INS_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(photos|signatures)\/[A-Za-z0-9_-]+\.(jpg|jpeg|png)$/i;

/** Id de la inspección a la que pertenece una clave de evidencia, o `null` si la clave no es de evidencia. */
export function inspeccionDeClaveEvidencia(clave: string): string | null {
  const partes = CLAVE_EVIDENCIA.exec(clave);
  return partes ? partes[1].toLowerCase() : null;
}

/**
 * Cuerpo de `POST /mantenimiento/storage/evidencias/confirmar` (GAF-39, decisión C15): después de subir una foto o firma
 * con la URL firmada, el teléfono confirma que llegó. El servidor comprueba en el almacenamiento que el archivo existe y
 * la marca como recibida. Confirmar varias veces es inofensivo.
 */
export const ConfirmarEvidenciaSchema = z.object({
  key: z
    .string()
    .min(1)
    .refine((clave) => inspeccionDeClaveEvidencia(clave) !== null, {
      message: 'La clave debe ser de una evidencia: inspections/INS_<id>/photos|signatures/<archivo>',
    })
    .describe('Clave de la foto o firma en el almacenamiento'),
});
export type ConfirmarEvidencia = z.infer<typeof ConfirmarEvidenciaSchema>;

/**
 * Una evidencia referenciada por la sincronización está PENDIENTE hasta que su archivo existe en el almacenamiento;
 * entonces queda RECIBIDA (con la fecha en que el servidor lo comprobó).
 */
export const EstadoEvidenciaSchema = z.enum(['PENDIENTE', 'RECIBIDA']);
export type EstadoEvidencia = z.infer<typeof EstadoEvidenciaSchema>;

/** Evidencia de la inspección de un documento, tal como la muestra el detalle del documento. */
export const EvidenciaDocumentoSchema = z.object({
  id: z.string().uuid(),
  tipo: z.enum(['PHOTO', 'SIGNATURE', 'PLAN']),
  storageKey: z.string().min(1),
  /** ISO 8601 de la captura en el teléfono. */
  capturadaEn: z.string(),
  estado: EstadoEvidenciaSchema,
  /** ISO 8601 de la comprobación del servidor; `null` mientras está pendiente. */
  recibidaEn: z.string().nullable(),
});
export type EvidenciaDocumento = z.infer<typeof EvidenciaDocumentoSchema>;

/**
 * El teléfono guarda cada evidencia en `inspections/INS_<id local>/...` antes de conocer la inspección del servidor.
 * Al subirla y al registrarla, la clave remota usa el id de la inspección del servidor. `null` si la ruta no es de
 * evidencia.
 */
export function claveEvidenciaDeInspeccion(rutaLocal: string, inspeccionId: string): string | null {
  const segmento = /^inspections\/INS_[^/]+\//;
  if (!segmento.test(rutaLocal)) return null;
  const clave = rutaLocal.replace(segmento, `inspections/INS_${inspeccionId}/`);
  return inspeccionDeClaveEvidencia(clave) ? clave : null;
}
