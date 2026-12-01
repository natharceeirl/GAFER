import { z } from 'zod';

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
