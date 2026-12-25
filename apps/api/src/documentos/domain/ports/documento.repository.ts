import { Documento, EstadoDocumento, EstadoPdf } from '../documento';
import { ContextoTransaccional, TipoDocumento } from './numerador-correlativo.port';

/** Fila de la cola de revisión / listado. */
export interface DocumentoResumenLectura {
  id: string;
  /** `null` hasta que el documento se aprueba (spec §2). */
  codigo: string | null;
  clienteId: string;
  /** Razón social del cliente. */
  cliente: string;
  /** Nombre de la sede/proyecto, si el documento tiene uno. */
  proyecto: string | null;
  /** Inspección de campo de la que sale el documento (fotos y firma del PDF), si tiene una. */
  inspeccionId: string | null;
  tipo: TipoDocumento;
  numeroCorrelativo: number | null;
  estado: EstadoDocumento;
  /** AAAA-MM-DD */
  fecha: string;
  /** Estado de la generación del PDF; nulo si nadie lo ha pedido. */
  pdfEstado: EstadoPdf | null;
}

export interface TransicionLectura {
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  actorId: string | null;
  actorUsuario: string;
  actorRol: string;
  motivo: string | null;
  /** ISO 8601 */
  fecha: string;
}

export interface PdfLectura {
  estado: EstadoPdf | null;
  /** ISO 8601 */
  generadoAt: string | null;
  error: string | null;
  /** SHA-256 (hex) del PDF emitido; `null` hasta que se genere (GAF-56). */
  sha256: string | null;
  /** Versión del PDF vigente (GAF-51): 1 salvo que el documento se haya reabierto con un PDF emitido. */
  version: number;
}

/** GAF-51: PDF emitido que quedó reemplazado al reabrir el documento. Se conserva y sigue siendo descargable. */
export interface VersionPdfLectura {
  version: number;
  sha256: string;
  /** ISO 8601 */
  generadoAt: string | null;
  /** Quién aprobó esa versión (última aprobación anterior a la reapertura), si consta. */
  aprobadoPor: { usuario: string; rol: string } | null;
  reemplazadoPor: { usuario: string; rol: string };
  motivo: string;
  /** ISO 8601 */
  reemplazadoAt: string;
}

/** Lo necesario para servir el archivo de una versión anterior y verificar su huella. */
export interface VersionPdfAlmacenada {
  version: number;
  codigo: string;
  storageKey: string;
  sha256: string;
}

export interface DocumentoDetalleLectura extends DocumentoResumenLectura {
  transiciones: TransicionLectura[];
  pdf: PdfLectura;
  /** PDF anteriores, de la versión más antigua a la más reciente. */
  versionesPdf: VersionPdfLectura[];
}

/** GAF-48: por qué se devolvió al técnico la inspección de un documento OBSERVADO (su última observación). */
export interface ObservacionVigenteLectura {
  inspeccionId: string;
  documentoId: string;
  /** `null`: el informe observado aún no se aprobó, así que no tiene número. */
  documentoCodigo: string | null;
  motivo: string;
  actorUsuario: string;
  actorRol: string;
  /** ISO 8601 */
  fecha: string;
}

export interface FiltroDocumentos {
  estado?: EstadoDocumento;
  tipo?: TipoDocumento;
  clienteId?: string;
}

export interface DocumentoRepository {
  /** Inserta o actualiza el documento y persiste sus transiciones y versiones de PDF archivadas pendientes. */
  guardar(documento: Documento, contexto?: ContextoTransaccional): Promise<void>;
  /** Con contexto transaccional bloquea la fila hasta cerrar la transacción. */
  buscarPorId(id: string, contexto?: ContextoTransaccional): Promise<Documento | null>;
  /** Documento vinculado a la inspección (a lo sumo uno), o `null`. */
  buscarPorInspeccion(inspeccionId: string, contexto?: ContextoTransaccional): Promise<Documento | null>;
  listar(filtro: FiltroDocumentos): Promise<DocumentoResumenLectura[]>;
  obtenerDetalle(id: string): Promise<DocumentoDetalleLectura | null>;
  /** De las inspecciones dadas, las que tienen su documento OBSERVADO, con la última observación de cada una. */
  observacionesVigentes(inspeccionIds: string[]): Promise<ObservacionVigenteLectura[]>;
  /** GAF-51: una versión anterior del PDF del documento, o `null` si no existe. */
  buscarVersionPdf(documentoId: string, version: number): Promise<VersionPdfAlmacenada | null>;
}

export const DOCUMENTO_REPOSITORY = Symbol('DOCUMENTO_REPOSITORY');
