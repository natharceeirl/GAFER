import type { CertificadoEmitido, CrearReporteRoedores, EstadoDocumento, ReporteRoedoresCreado } from '@gafer/contracts';
import { ContenidoInformeSchema, EstadoVistaPreviaSchema, type EstadoVistaPrevia } from '@gafer/contracts';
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

/**
 * Vista previa (borrador) del PDF de un documento en revisión u observado: la dibuja el worker con el mismo generador
 * del PDF final y la marca "BORRADOR". Nunca usa las rutas del PDF final.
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

/** GAF-51: solo el Administrador; el motivo es obligatorio. */
export async function reabrirDocumento(id: string, motivo: string): Promise<void> {
  await apiFetch(`${RUTA}/${id}/reabrir`, { metodo: 'POST', cuerpo: { motivo: motivo.trim() } });
}

/**
 * GAF-63: Reporte de Inspección de Roedores de una sede (proyecto). Sin visita, el servidor toma la última con
 * estaciones registradas. Queda en revisión; su PDF se genera al aprobarlo.
 */
export function crearReporteRoedores(datos: CrearReporteRoedores): Promise<ReporteRoedoresCreado> {
  return apiFetch<ReporteRoedoresCreado>(`${RUTA}/reportes-roedores`, { metodo: 'POST', cuerpo: datos });
}

/** GAF-51: PDF de una versión anterior del documento. */
export function descargarPdfVersion(id: string, version: number): Promise<Blob> {
  return apiFetchBlob(`${RUTA}/${id}/pdf/versiones/${version}`);
}

/** Certificado de Saneamiento Ambiental de un informe aprobado: se emite ya aprobado y su PDF se genera enseguida. */
export function emitirCertificado(informeId: string): Promise<CertificadoEmitido> {
  return apiFetch<CertificadoEmitido>(`${RUTA}/${informeId}/certificado`, { metodo: 'POST' });
}
