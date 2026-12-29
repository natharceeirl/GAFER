import type {
  CertificadoEmitido,
  CorreccionContenidoInforme,
  CrearReporteRoedores,
  EmitirCertificado,
  EstadoDocumento,
  ReabrirDocumento,
  ReporteRoedoresCreado,
  SeleccionPdfInforme,
} from '@gafer/contracts';
import { ContenidoInformeSchema, ContenidoReporteRoedoresSchema, EdicionContenidoInformeSchema, EdicionSeleccionPdfInformeSchema, EstadoVistaPreviaSchema, type EstadoVistaPrevia } from '@gafer/contracts';
import { apiFetch, apiFetchBlob } from '../../../shared/api/http-client';
import {
  detalleDeApi,
  filaDeApi,
  type DocumentoDetalleApi,
  type DocumentoFila,
  type DocumentoResumenApi,
  type DocumentoVista,
  type TipoDocumentoApi,
} from '../model/documento-mapper';

const RUTA = '/documentos';

export interface FiltrosDocumentos {
  estado?: EstadoDocumento;
  tipo?: TipoDocumentoApi;
  clienteId?: string;
}

export async function listarDocumentos(filtros: FiltrosDocumentos = {}): Promise<DocumentoFila[]> {
  const documentos = await apiFetch<DocumentoResumenApi[]>(RUTA, { consulta: { ...filtros } });
  return documentos.map(filaDeApi);
}

export async function obtenerDocumento(id: string): Promise<DocumentoVista> {
  return detalleDeApi(await apiFetch<DocumentoDetalleApi>(`${RUTA}/${id}`));
}

export async function obtenerContenidoInforme(id: string) {
  return ContenidoInformeSchema.parse(await apiFetch(`${RUTA}/${id}/contenido`));
}

/** Contenido de un reporte de roedores, como lo imprime su PDF. */
export async function obtenerContenidoReporte(id: string) {
  return ContenidoReporteRoedoresSchema.parse(await apiFetch(`${RUTA}/${id}/contenido-reporte`));
}

/** Valores corregibles, opciones del catálogo e historial de correcciones del informe (Spec §4). */
export async function obtenerEdicionContenido(id: string) {
  return EdicionContenidoInformeSchema.parse(await apiFetch(`${RUTA}/${id}/contenido/edicion`));
}

/** Guarda las secciones corregidas; `version` es la leída (409 si otra persona guardó antes). */
export async function corregirContenido(id: string, correccion: CorreccionContenidoInforme) {
  return EdicionContenidoInformeSchema.parse(await apiFetch(`${RUTA}/${id}/contenido`, { metodo: 'PUT', cuerpo: correccion }));
}

/** Anexos y fotografías que lleva el PDF del informe y el historial de cambios (Spec §4, §6.1, §9). */
export async function obtenerSeleccionPdf(id: string) {
  return EdicionSeleccionPdfInformeSchema.parse(await apiFetch(`${RUTA}/${id}/seleccion-pdf`));
}

/** Guarda lo elegido; `version` es la leída (409 si otra persona guardó antes). */
export async function guardarSeleccionPdf(id: string, seleccion: SeleccionPdfInforme) {
  return EdicionSeleccionPdfInformeSchema.parse(await apiFetch(`${RUTA}/${id}/seleccion-pdf`, { metodo: 'PUT', cuerpo: seleccion }));
}

export function descargarEvidenciaInforme(id: string, evidenciaId: string): Promise<Blob> {
  return apiFetchBlob(`${RUTA}/${id}/evidencias/${encodeURIComponent(evidenciaId)}/archivo`);
}

export async function transicionarDocumento(id: string, nuevoEstado: EstadoDocumento, motivo?: string): Promise<void> {
  const texto = motivo?.trim();
  await apiFetch(`${RUTA}/${id}/transicion`, { metodo: 'POST', cuerpo: texto ? { nuevoEstado, motivo: texto } : { nuevoEstado } });
}

export async function solicitarPdf(id: string): Promise<void> {
  await apiFetch(`${RUTA}/${id}/pdf`, { metodo: 'POST' });
}

export function descargarPdf(id: string): Promise<Blob> {
  return apiFetchBlob(`${RUTA}/${id}/pdf`);
}

/** GAF-51: solo el Administrador; el motivo se elige del catálogo de motivos de modificación (spec §7.7). */
export async function reabrirDocumento(id: string, { motivoCatalogo, detalle }: { motivoCatalogo: string; detalle?: string }): Promise<void> {
  const cuerpo: ReabrirDocumento = detalle?.trim() ? { motivoCatalogo, detalle: detalle.trim() } : { motivoCatalogo };
  await apiFetch(`${RUTA}/${id}/reabrir`, { metodo: 'POST', cuerpo });
}

/**
 * GAF-63: Reporte de Inspección de Roedores de una sede (proyecto). Sin visita, el servidor toma la última con
 * estaciones registradas. Queda en revisión; su PDF se genera al aprobarlo.
 */
export function crearReporteRoedores(datos: CrearReporteRoedores): Promise<ReporteRoedoresCreado> {
  return apiFetch<ReporteRoedoresCreado>(`${RUTA}/reportes-roedores`, { metodo: 'POST', cuerpo: datos });
}

export interface ReporteRegenerado {
  id: string;
  estado: EstadoDocumento;
  codigo: string | null;
  /** Versión de los datos congelados que queda vigente (1 es la de la creación). */
  version: number;
  visitaId: string;
  fechaVisita: string;
}

/**
 * Spec §4: vuelve a congelar en el MISMO reporte el mapa murino actual de su visita (tras corregir las estaciones). No
 * lo anula ni crea otro; el número se asigna al aprobar. Un reporte observado vuelve a revisión.
 */
export function regenerarReporte(id: string): Promise<ReporteRegenerado> {
  return apiFetch<ReporteRegenerado>(`${RUTA}/${id}/regenerar-reporte`, { metodo: 'POST' });
}

/**
 * Spec §8.3: vista previa (borrador) del PDF de un reporte en revisión u observado. La dibuja el worker con el mismo
 * generador del PDF final y la marca "BORRADOR". Nunca usa las rutas del PDF final.
 */
export async function solicitarVistaPrevia(id: string): Promise<EstadoVistaPrevia> {
  return EstadoVistaPreviaSchema.parse(await apiFetch(`${RUTA}/${id}/vista-previa`, { metodo: 'POST' }));
}

export async function consultarVistaPrevia(id: string, solicitudId: string): Promise<EstadoVistaPrevia> {
  return EstadoVistaPreviaSchema.parse(await apiFetch(`${RUTA}/${id}/vista-previa/${solicitudId}`));
}

export function descargarVistaPrevia(id: string, solicitudId: string): Promise<Blob> {
  return apiFetchBlob(`${RUTA}/${id}/vista-previa/${solicitudId}/pdf`);
}

export function descargarPdfVersion(id: string, version: number): Promise<Blob> {
  return apiFetchBlob(`${RUTA}/${id}/pdf/versiones/${version}`);
}

/** Certificado de Saneamiento Ambiental de un informe aprobado: se emite ya aprobado y su PDF se genera enseguida. */
/** Spec §4, §7.3: quien emite ingresa las fechas de emisión y de vencimiento. */
export function emitirCertificado(informeId: string, fechas: EmitirCertificado): Promise<CertificadoEmitido> {
  return apiFetch<CertificadoEmitido>(`${RUTA}/${informeId}/certificado`, { metodo: 'POST', cuerpo: fechas });
}
