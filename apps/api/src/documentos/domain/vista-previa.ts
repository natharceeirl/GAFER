import { ESTADOS_CON_VISTA_PREVIA, ETIQUETAS_ESTADO_DOCUMENTO } from '@gafer/contracts';
import type { EstadoDocumento } from './documento';

/**
 * Reglas de la vista previa (borrador) del PDF. Solo tiene sentido mientras el documento está en revisión u observado:
 * antes no hay contenido que revisar y, desde la aprobación, existe el PDF final.
 */
export function admiteVistaPrevia(estado: EstadoDocumento): boolean {
  return (ESTADOS_CON_VISTA_PREVIA as readonly EstadoDocumento[]).includes(estado);
}

/** Mensaje para quien pide la vista previa de un documento en otro estado. */
export function motivoSinVistaPrevia(codigo: string, estado: EstadoDocumento): string {
  return (
    `La vista previa solo está disponible mientras el documento está en revisión u observado. ` +
    `Estado actual del documento ${codigo}: ${ETIQUETAS_ESTADO_DOCUMENTO[estado]}.`
  );
}

/**
 * Clave del archivo temporal de la vista previa. Va en su propio prefijo, nunca en el del PDF emitido
 * (`clavePdfDocumento`): una vista previa no puede pasar por el PDF final ni pisarlo.
 */
export function claveVistaPrevia(documentoId: string, solicitudId: string): string {
  return `vistas-previas/${documentoId}/${solicitudId}.pdf`;
}
