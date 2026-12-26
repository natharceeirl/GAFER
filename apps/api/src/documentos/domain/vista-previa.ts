import { admiteVistaPrevia, ETIQUETAS_ESTADO_DOCUMENTO, TIEMPO_MAXIMO_VISTA_PREVIA_MS } from '@gafer/contracts';
import type { EstadoDocumento } from './documento';
import type { TipoDocumento } from './ports/numerador-correlativo.port';
import type { DocumentoDetalleLectura } from './ports/documento.repository';

/**
 * Reglas de la vista previa (borrador) del PDF de un reporte en revisión (spec §8.3). Solo tiene sentido mientras el
 * reporte está en revisión u observado: antes no hay nada que revisar y, desde la aprobación, existe el PDF final.
 */
export { admiteVistaPrevia, TIEMPO_MAXIMO_VISTA_PREVIA_MS };

/** Un borrador vive a lo sumo un día: luego el limpiador del worker lo borra. */
export const VIGENCIA_VISTA_PREVIA_MS = 24 * 60 * 60 * 1000;

export const PREFIJO_VISTAS_PREVIAS = 'vistas-previas/';

/** Mensaje para quien pide la vista previa de un documento que no la admite. */
export function motivoSinVistaPrevia(tipo: TipoDocumento, estado: EstadoDocumento): string {
  if (tipo !== 'REPORTE') {
    return 'La vista previa solo está disponible para el Reporte de Inspección de Roedores. El contenido del informe se revisa en esta misma pantalla.';
  }
  return (
    'La vista previa solo está disponible mientras el documento está en revisión u observado. ' +
    `Estado actual del documento: ${ETIQUETAS_ESTADO_DOCUMENTO[estado]}.`
  );
}

export const MENSAJE_VISTA_PREVIA_DESACTUALIZADA =
  'El documento cambió desde que pidió la vista previa. Pida una nueva para ver su contenido actual.';
export const MENSAJE_VISTA_PREVIA_NO_EXISTE = 'La vista previa no existe o ya venció. Pida una nueva.';

/** Prefijo de los borradores de un documento: borrarlos todos es borrar este prefijo. */
export function prefijoVistasPreviasDe(documentoId: string): string {
  return `${PREFIJO_VISTAS_PREVIAS}${documentoId}/`;
}

/**
 * Clave del archivo temporal de la vista previa. Va en su propio prefijo, nunca en el del PDF emitido
 * (`clavePdfDocumento`): una vista previa no puede pasar por el PDF final ni pisarlo.
 */
export function claveVistaPrevia(documentoId: string, solicitudId: string): string {
  return `${prefijoVistasPreviasDe(documentoId)}${solicitudId}.pdf`;
}

/** El borrador lleva "BORRADOR" en el nombre; sin número aún, lo dice. */
export function nombreArchivoVistaPrevia(tipo: TipoDocumento, codigo: string | null): string {
  return `BORRADOR-${codigo ?? `${tipo}-sin-numero`}.pdf`;
}

/**
 * Revisión del documento: cambia con cada transición (observar, aprobar, reabrir, anular) y con cada nueva versión del
 * PDF. Un borrador queda ligado a la revisión con que se pidió y no se entrega para otra.
 */
export function revisionDocumento(detalle: Pick<DocumentoDetalleLectura, 'estado' | 'transiciones' | 'pdf'>): string {
  const ultima = detalle.transiciones[detalle.transiciones.length - 1]?.fecha ?? '';
  return `${detalle.estado}|v${detalle.pdf.version}|t${detalle.transiciones.length}|${ultima}`;
}

/** ¿Pasó el tiempo máximo sin que el worker terminara? */
export function vistaPreviaVencida(solicitadaEn: string, ahora: Date, limiteMs = TIEMPO_MAXIMO_VISTA_PREVIA_MS): boolean {
  return ahora.getTime() - new Date(solicitadaEn).getTime() > limiteMs;
}
