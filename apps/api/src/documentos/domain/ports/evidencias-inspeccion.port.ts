import { EvidenciaDocumento } from '@gafer/contracts';

/** Evidencia registrada por la sincronización (REGISTRO_ARCHIVO), con su recepción si ya consta. */
export interface EvidenciaRegistrada {
  id: string;
  tipo: EvidenciaDocumento['tipo'];
  storageKey: string;
  /** ISO 8601 de la captura en el teléfono. */
  capturadaEn: string;
  /** ISO 8601 de cuando el servidor comprobó que el archivo existe; `null` = pendiente. */
  recibidaEn: string | null;
}

/** Fotos y firmas de la inspección de un documento y su recepción en el almacenamiento (GAF-39). */
export interface EvidenciasInspeccionPort {
  /** De la más antigua a la más reciente (orden de captura). */
  listar(inspeccionId: string): Promise<EvidenciaRegistrada[]>;
  /** Marca como recibidas las que sigan pendientes; una ya recibida conserva su fecha. Devuelve la fecha usada. */
  marcarRecibidas(ids: string[]): Promise<string>;
}

export const EVIDENCIAS_INSPECCION = Symbol('EVIDENCIAS_INSPECCION');

/** Texto de la 409 al aprobar con evidencias pendientes: dice cuántas fotos y firmas faltan y qué hacer. */
export function mensajeEvidenciasPendientes(pendientes: Pick<EvidenciaRegistrada, 'tipo'>[]): string {
  const fotos = pendientes.filter((e) => e.tipo !== 'SIGNATURE').length;
  const firmas = pendientes.length - fotos;
  const partes = [
    fotos ? `${fotos} ${fotos === 1 ? 'foto' : 'fotos'}` : null,
    firmas ? `${firmas} ${firmas === 1 ? 'firma' : 'firmas'}` : null,
  ].filter((p): p is string => p !== null);
  return (
    `No se puede aprobar el documento: ${partes.join(' y ')} de la inspección ${pendientes.length === 1 ? 'aún no llega' : 'aún no llegan'} ` +
    'al servidor (pendientes). El PDF aprobado no se puede modificar después; espere a que la app termine de subirlas y vuelva a intentarlo.'
  );
}
