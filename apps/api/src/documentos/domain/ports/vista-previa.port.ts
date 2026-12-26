/**
 * Puertos de la vista previa (borrador) del PDF de un reporte en revisión (spec §8.3). La dibuja `apps/worker` con el
 * mismo generador del PDF final, porque el dibujo (pdfkit/pdf-lib) vive allí; el servidor HTTP solo encola y consulta.
 * El resultado es un archivo temporal: no es el PDF emitido, no tiene huella SHA-256 ni versión y no cambia el documento.
 */

export const COLA_VISTA_PREVIA_PDF = 'vista-previa-pdf';

export interface TrabajoVistaPreviaPdf {
  documentoId: string;
  /** Identifica la solicitud: es el id del trabajo en la cola y forma la clave del archivo temporal. */
  solicitudId: string;
  /**
   * Revisión del documento al pedirla (`revisionDocumento`). El borrador vale solo para esa revisión: si el documento
   * cambia (se observa, se aprueba, se reabre) el borrador ya no se dibuja ni se entrega.
   */
  revision: string;
  /** ISO 8601 del pedido: pasado el tiempo máximo sin terminar, la solicitud se da por fallida. */
  solicitadaEn: string;
}

export type EstadoTrabajoVistaPrevia = 'PENDIENTE' | 'LISTA' | 'ERROR';

export interface ConsultaTrabajoVistaPrevia extends TrabajoVistaPreviaPdf {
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
 * Archivos temporales de las vistas previas, bajo su propio prefijo (`vistas-previas/`), nunca en el del PDF emitido.
 * No se acumulan: se borran al pedir otra del mismo documento, al cambiar de estado el documento y pasadas 24 horas.
 */
export interface AlmacenVistaPreviaPort {
  guardar(clave: string, contenido: Buffer): Promise<void>;
  /** `null` si el archivo no existe (aún no está lista, se borró o venció). */
  obtener(clave: string): Promise<Buffer | null>;
  /** Borra todas las vistas previas del documento. Devuelve cuántos archivos borró. */
  eliminarDeDocumento(documentoId: string): Promise<number>;
  /** Borra las vistas previas guardadas antes de `limite`. Devuelve cuántos archivos borró. */
  eliminarAnterioresA(limite: Date): Promise<number>;
}
export const ALMACEN_VISTA_PREVIA = Symbol('ALMACEN_VISTA_PREVIA');

/** Reloj de las vistas previas (las pruebas lo adelantan para simular la espera). */
export const RELOJ_VISTA_PREVIA = Symbol('RELOJ_VISTA_PREVIA');

/**
 * Dibujo de la vista previa: el mismo renderizador del PDF final con la marca de agua "BORRADOR" en cada hoja. Lo
 * arma `apps/worker` (mismo contrato que `PdfRendererPort`).
 */
export const PDF_RENDERER_VISTA_PREVIA = Symbol('PDF_RENDERER_VISTA_PREVIA');
