import type {
  CertificadoDeInforme,
  CertificadoSaneamiento,
  CrearReporteRoedores,
  EstadoDocumento,
  EstadoEvidencia,
  EvidenciaDocumento,
  VersionPdfDocumento,
} from '@gafer/contracts';

/**
 * Único punto de traducción entre el API de documentos (`/documentos`) y el modelo de vista.
 * El API devuelve `proyecto` nulo cuando el documento no tiene sede y puede devolver el tipo CERTIFICADO,
 * que aún no figura en `TipoDocumentoSchema`: por eso la vista usa su propio tipo.
 */

export type TipoDocumentoApi = 'INFORME' | 'REPORTE' | 'CERTIFICADO';
export type EstadoPdf = 'PENDIENTE' | 'GENERANDO' | 'GENERADO' | 'ERROR';

/** Elemento de `GET /documentos` (DocumentoResumenResponseDto). */
export interface DocumentoResumenApi {
  id: string;
  /** `null` hasta que el documento se aprueba: el número se asigna al aprobar (spec §2). */
  codigo: string | null;
  clienteId: string;
  cliente: string;
  proyecto: string | null;
  tipo: TipoDocumentoApi;
  numeroCorrelativo: number | null;
  estado: EstadoDocumento;
  fecha: string;
  /** Estado de la generación del PDF; nulo si nadie lo ha pedido. */
  pdfEstado?: EstadoPdf | null;
}

export interface TransicionApi {
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  actorId: string | null;
  actorUsuario: string;
  actorRol: string;
  motivo: string | null;
  fecha: string;
}

export interface PdfApi {
  estado: EstadoPdf | null;
  generadoAt: string | null;
  error: string | null;
  /** Versión del PDF vigente (GAF-51). */
  version?: number;
}

/** `GET /documentos/:id` (DocumentoDetalleResponseDto). */
export interface DocumentoDetalleApi extends DocumentoResumenApi {
  inspeccionId?: string | null;
  transiciones: TransicionApi[];
  pdf: PdfApi;
  /** PDF anteriores, reemplazados al reabrir el documento (GAF-51). */
  versionesPdf?: VersionPdfDocumento[];
  /** Fotos y firmas de la inspección y si su archivo ya llegó al servidor (GAF-39). */
  evidencias?: EvidenciaDocumento[];
  /** Solo en un INFORME: si su servicio requiere certificado, si se puede emitir y el emitido. */
  certificado?: CertificadoDeInforme | null;
  /** Solo en un CERTIFICADO: sus datos congelados al emitirlo. */
  datosCertificado?: CertificadoSaneamiento | null;
  origenReporte?: CrearReporteRoedores;
  correccionReporte?: CorreccionReporteApi;
}

/**
 * Spec §4: en un reporte de roedores en revisión u observado, dónde se corrige cada parte: las estaciones en el mapa
 * murino de su visita (y luego se regenera el reporte) y las secciones de texto en el informe de esa visita.
 */
export interface CorreccionReporteApi {
  proyectoId: string;
  visitaId: string;
  fechaVisita: string;
  /** `null` si la visita no tiene informe. */
  informeVisita: { id: string; codigo: string | null; estado: EstadoDocumento } | null;
}

/** Foto o firma de la inspección, lista para mostrar (GAF-39). */
export interface EvidenciaVista {
  id: string;
  etiqueta: 'Foto' | 'Firma' | 'Plano';
  capturadaEn: string;
  estado: EstadoEvidencia;
  recibidaEn: string | null;
}

export interface EvidenciasVista {
  items: EvidenciaVista[];
  /** Cuántas siguen sin llegar: mientras haya alguna, el documento no se aprueba (el API responde 409). */
  pendientes: number;
}

/** Fila de la bandeja y del Dashboard. */
export interface DocumentoFila {
  id: string;
  /** `null` hasta que el documento se aprueba; se muestra con `codigoDocumentoVisible`. */
  codigo: string | null;
  clienteId: string;
  cliente: string;
  proyecto: string;
  tipo: TipoDocumentoApi;
  estado: EstadoDocumento;
  fecha: string;
  pdfEstado: EstadoPdf | null;
}

export interface EventoHistorial {
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  usuario: string;
  rol: string;
  motivo: string | null;
  fecha: string;
}

/** PDF anterior del documento, listo para mostrar (GAF-51). */
export interface VersionPdfVista {
  version: number;
  sha256: string;
  generadoAt: string | null;
  /** «USUARIO · Rol» de quien aprobó esa versión, si consta. */
  aprobadoPor: string | null;
  /** «USUARIO · Rol» de quien reabrió el documento. */
  reemplazadoPor: string;
  motivo: string;
  reemplazadoAt: string;
}

export interface DocumentoVista {
  fila: DocumentoFila;
  numeroCorrelativo: number | null;
  inspeccionId: string | null;
  historial: EventoHistorial[];
  pdf: PdfApi;
  versionesPdf: VersionPdfVista[];
  evidencias: EvidenciasVista;
  certificado: CertificadoDeInforme | null;
  datosCertificado: CertificadoSaneamiento | null;
  origenReporte?: CrearReporteRoedores;
  correccionReporte?: CorreccionReporteApi;
}

const ETIQUETA_EVIDENCIA: Record<EvidenciaDocumento['tipo'], EvidenciaVista['etiqueta']> = {
  PHOTO: 'Foto',
  SIGNATURE: 'Firma',
  PLAN: 'Plano',
};

function evidenciasDeApi(evidencias: EvidenciaDocumento[] = []): EvidenciasVista {
  return {
    items: evidencias.map((e) => ({
      id: e.id,
      etiqueta: ETIQUETA_EVIDENCIA[e.tipo],
      capturadaEn: e.capturadaEn,
      estado: e.estado,
      recibidaEn: e.recibidaEn,
    })),
    pendientes: evidencias.filter((e) => e.estado === 'PENDIENTE').length,
  };
}

const ROL: Record<string, string> = {
  ADMINISTRADOR: 'Administrador',
  SUPERVISOR: 'Supervisor',
  TECNICO_OPERADOR: 'Técnico Operador',
};

export function filaDeApi(d: DocumentoResumenApi): DocumentoFila {
  return {
    id: d.id,
    codigo: d.codigo,
    clienteId: d.clienteId,
    cliente: d.cliente,
    proyecto: d.proyecto ?? 'Sin sede',
    tipo: d.tipo,
    estado: d.estado,
    fecha: d.fecha,
    pdfEstado: d.pdfEstado ?? null,
  };
}

export function detalleDeApi(d: DocumentoDetalleApi): DocumentoVista {
  return {
    fila: filaDeApi(d),
    numeroCorrelativo: d.numeroCorrelativo,
    inspeccionId: d.inspeccionId ?? null,
    historial: d.transiciones.map((t) => ({
      estadoAnterior: t.estadoAnterior,
      estadoNuevo: t.estadoNuevo,
      usuario: t.actorUsuario,
      rol: ROL[t.actorRol] ?? t.actorRol,
      motivo: t.motivo,
      fecha: t.fecha,
    })),
    pdf: d.pdf,
    versionesPdf: (d.versionesPdf ?? []).map((v) => ({
      version: v.version,
      sha256: v.sha256,
      generadoAt: v.generadoAt,
      aprobadoPor: v.aprobadoPor ? actorLegible(v.aprobadoPor) : null,
      reemplazadoPor: actorLegible(v.reemplazadoPor),
      motivo: v.motivo,
      reemplazadoAt: v.reemplazadoAt,
    })),
    evidencias: evidenciasDeApi(d.evidencias),
    certificado: d.certificado ?? null,
    datosCertificado: d.datosCertificado ?? null,
    ...(d.origenReporte && { origenReporte: d.origenReporte }),
    ...(d.correccionReporte && { correccionReporte: d.correccionReporte }),
  };
}

/** Nombre del tipo de documento para mostrar (el API envía el código). */
export function etiquetaTipoDocumento(tipo: TipoDocumentoApi): string {
  return ETIQUETA_TIPO[tipo] ?? tipo;
}

/** Emitir el certificado de un informe: Administrador y Supervisor, cuando el API indica que hoy se puede. */
export function puedeEmitirCertificado(rol: string, certificado: CertificadoDeInforme | null): boolean {
  return (rol === 'ADMINISTRADOR' || rol === 'SUPERVISOR') && certificado?.emitible === true;
}

function actorLegible(actor: { usuario: string; rol: string }): string {
  return `${actor.usuario} · ${ROL[actor.rol] ?? actor.rol}`;
}

const ETIQUETA_PDF: Record<EstadoPdf, string> = {
  PENDIENTE: 'Pendiente',
  GENERANDO: 'Generando',
  GENERADO: 'Generado',
  ERROR: 'Con error',
};

export function etiquetaPdf(estado: EstadoPdf | null): string {
  return estado ? ETIQUETA_PDF[estado] : 'Sin generar';
}

/** Columna PDF de la lista: lo que aún no existe (o espera en cola) se lee como «Pendiente». */
export function etiquetaPdfLista(estado: EstadoPdf | null): string {
  return estado === null || estado === 'PENDIENTE' ? 'Pendiente' : ETIQUETA_PDF[estado];
}

export const ETIQUETA_TIPO: Record<TipoDocumentoApi, string> = {
  INFORME: 'Informe',
  REPORTE: 'Reporte',
  CERTIFICADO: 'Certificado',
};

/** Generar, reintentar y descargar el PDF: Administrador y Supervisor (el API lo exige igual). */
export function puedeGestionarPdf(rol: string): boolean {
  return rol === 'ADMINISTRADOR' || rol === 'SUPERVISOR';
}

/** Observar y marcar como enviado: Administrador y Supervisor (el API lo exige igual). */
export function puedeRevisarDocumento(rol: string): boolean {
  return rol === 'ADMINISTRADOR' || rol === 'SUPERVISOR';
}

/** La observación más reciente del historial (GAF-48), o `null` si nunca se observó. */
export function ultimaObservacion(historial: EventoHistorial[]): EventoHistorial | null {
  return [...historial].reverse().find((e) => e.estadoNuevo === 'OBSERVADO') ?? null;
}

/** Spec §4: el Administrador y el Supervisor corrigen el reporte de roedores antes de aprobarlo. */
export function puedeCorregirReporte(rol: string, tipo: TipoDocumentoApi, estado: EstadoDocumento): boolean {
  return puedeRevisarDocumento(rol) && tipo === 'REPORTE' && (estado === 'ENVIADO_A_REVISION' || estado === 'OBSERVADO');
}

/** Spec §4: un informe aprobado o enviado ya no se corrige directamente: el Administrador lo reabre antes. */
export function informeYaAprobado(estado: EstadoDocumento): boolean {
  return estado === 'APROBADO' || estado === 'ENVIADO';
}

/** Se marca como enviado al cliente (GAF-52) un documento aprobado cuyo PDF ya está emitido. */
export function puedeMarcarEnviado(estado: EstadoDocumento, pdf: PdfApi): boolean {
  return estado === 'APROBADO' && pdf.estado === 'GENERADO';
}

/** El PDF solo se genera para documentos aprobados o ya enviados al cliente. */
export function puedeGenerarPdf(estado: EstadoDocumento): boolean {
  return estado === 'APROBADO' || estado === 'ENVIADO';
}

/**
 * GAF-51 (decisión C4): solo el Administrador modifica un documento aprobado (o ya enviado), reabriéndolo con motivo.
 * Mientras el PDF se genera no se ofrece (el API respondería 409).
 */
export function puedeReabrirDocumento(rol: string, estado: EstadoDocumento, pdf: PdfApi): boolean {
  if (rol !== 'ADMINISTRADOR') return false;
  if (estado !== 'APROBADO' && estado !== 'ENVIADO') return false;
  return pdf.estado !== 'PENDIENTE' && pdf.estado !== 'GENERANDO';
}

const NOMBRE_EVIDENCIA: Record<EvidenciaVista['etiqueta'], [string, string]> = {
  Foto: ['foto', 'fotos'],
  Firma: ['firma', 'firmas'],
  Plano: ['plano', 'planos'],
};

/**
 * Por qué todavía no se puede aprobar (GAF-39): las fotos, firmas o planos que aún no llegan al servidor, p. ej.
 * «Faltan 2 fotos y 1 firma por llegar». `null` si no falta ninguna.
 */
export function motivoAprobacionBloqueada(evidencias: EvidenciasVista): string | null {
  if (evidencias.pendientes === 0) return null;
  const partes = (['Foto', 'Firma', 'Plano'] as const)
    .map((etiqueta) => [etiqueta, evidencias.items.filter((e) => e.etiqueta === etiqueta && e.estado === 'PENDIENTE').length] as const)
    .filter(([, n]) => n > 0)
    .map(([etiqueta, n]) => `${n} ${NOMBRE_EVIDENCIA[etiqueta][n === 1 ? 0 : 1]}`);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0];
  return `${evidencias.pendientes === 1 ? 'Falta' : 'Faltan'} ${lista} por llegar`;
}

/** E5: qué es el borrador del reporte de roedores (§6.2); se muestra en Mapa murino y en el documento. */
export const AYUDA_REPORTE_ROEDORES =
  'Es el Reporte de Inspección de Roedores para el cliente. Revíselo con la vista previa; recibe número y PDF al aprobarlo.';
