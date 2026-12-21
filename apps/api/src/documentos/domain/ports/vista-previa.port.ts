/**
 * Puertos de la vista previa (borrador) del PDF. La dibuja `apps/worker` con el mismo generador del PDF final, porque
 * el dibujo (pdfkit/pdf-lib) vive allí; el servidor HTTP solo encola y consulta. El resultado es un archivo temporal:
 * no es el PDF emitido, no tiene huella SHA-256 ni versión y no cambia el documento.
 */

export const COLA_VISTA_PREVIA_PDF = 'vista-previa-pdf';

export interface TrabajoVistaPreviaPdf {
  documentoId: string;
  /** Identifica la solicitud: es el id del trabajo en la cola y forma la clave del archivo temporal. */
  solicitudId: string;
}

export type EstadoTrabajoVistaPrevia = 'PENDIENTE' | 'LISTA' | 'ERROR';

export interface ConsultaTrabajoVistaPrevia {
  documentoId: string;
  estado: EstadoTrabajoVistaPrevia;
  /** Motivo del fallo cuando el estado es `ERROR`. */
  error: string | null;
}

/** Cola de trabajos de vista previa (Redis). Encolar puede fallar: quien llama responde el error. */
export interface ColaVistaPreviaPort {
  encolar(trabajo: TrabajoVistaPreviaPdf): Promise<void>;
  /** `null` si la solicitud no existe o ya venció. */
  consultar(solicitudId: string): Promise<ConsultaTrabajoVistaPrevia | null>;
}
export const COLA_VISTA_PREVIA = Symbol('COLA_VISTA_PREVIA');

/**
 * Dibujo de la vista previa: el mismo renderizador del PDF final con la marca de agua "BORRADOR" en cada hoja. Lo
 * arma `apps/worker` (mismo contrato que `PdfRendererPort`).
 */
export const PDF_RENDERER_VISTA_PREVIA = Symbol('PDF_RENDERER_VISTA_PREVIA');
