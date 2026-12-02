import { claveEvidenciaDeInspeccion, OperacionSync, PayloadArchivoSyncSchema } from '@gafer/contracts';

/** Foto o firma capturada en campo, ya subida al almacenamiento y registrada en la inspección. */
export interface EvidenciaInspeccion {
  /** `fileId` generado en el teléfono: identifica la evidencia y hace idempotente su registro. */
  id: string;
  inspeccionId: string;
  tipo: 'PHOTO' | 'SIGNATURE' | 'PLAN';
  /** Clave en el almacenamiento: `inspections/INS_<inspeccionId>/photos|signatures/<archivo>`. */
  storageKey: string;
  sha256: string;
  sizeBytes: number;
  mimeType: string;
  /** ISO 8601 del momento de la captura en el teléfono. */
  capturadaEn: string;
  /** Persona de la sesión que la sincronizó. */
  actorId: string;
  operationId: string;
}

/**
 * Convierte una operación REGISTRO_ARCHIVO (sync.v1) en evidencia de la inspección. La ruta local del teléfono lleva
 * su id local; la clave remota usa la inspección del servidor, igual que al subir el archivo. Devuelve `null` si la
 * operación no es de archivo o su contenido no es válido (la operación igual queda en la auditoría).
 */
export function evidenciaDesdeOperacion(
  op: OperacionSync,
  inspeccionId: string,
  actorId: string,
): EvidenciaInspeccion | null {
  if (op.tipo !== 'REGISTRO_ARCHIVO') return null;
  const payload = PayloadArchivoSyncSchema.safeParse(op.payload);
  if (!payload.success) return null;
  const storageKey = claveEvidenciaDeInspeccion(payload.data.localPathRelative, inspeccionId);
  if (!storageKey) return null;
  return {
    id: payload.data.fileId,
    inspeccionId,
    tipo: payload.data.fileType,
    storageKey,
    sha256: payload.data.sha256.toLowerCase(),
    sizeBytes: payload.data.sizeBytes,
    mimeType: payload.data.mimeType,
    capturadaEn: payload.data.capturedAt,
    actorId,
    operationId: op.operationId,
  };
}
