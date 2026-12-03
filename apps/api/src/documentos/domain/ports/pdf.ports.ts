/**
 * Puertos de la generación asíncrona del PDF (GAF-54 / PoC GAF-41).
 * El servidor HTTP solo encola; `apps/worker` renderiza. El motor concreto vive detrás de
 * `PdfRendererPort` para poder cambiarlo sin tocar el caso de uso.
 */

export interface EmpresaPdf {
  razonSocial: string | null;
  ruc: string | null;
  direccion: string | null;
  telefono: string | null;
}

export interface DirectorTecnicoPdf {
  nombre: string;
  cip: string;
  /** Imagen PNG/JPEG de la firma configurada en Mantenimiento (C7); `null` si no hay una utilizable. */
  firma: Buffer | null;
}

/** Quién aprobó el documento (Supervisor de Operaciones), según el historial de transiciones. */
export interface AprobacionPdf {
  usuario: string;
  /** Nombre completo del personal con ese usuario, si existe. */
  nombre: string | null;
  /** Cargo del actor al aprobar (`ADMINISTRADOR`, `SUPERVISOR`...). */
  cargo: string;
  /** ISO 8601 del momento de la aprobación. */
  fecha: string;
}

export interface ClientePdf {
  razonSocial: string;
  ruc: string;
  direccionFiscal: string;
  giroNegocio: string;
  contactoNombre: string;
  contactoCargo: string;
  contactoTelefono: string;
}

export interface SedePdf {
  nombre: string;
  direccion: string;
  distrito: string;
  provincia: string;
  departamento: string;
  contactoNombre: string;
  contactoCargo: string;
}

export interface InsumoPdf {
  producto: string;
  principioActivo: string;
  registroDigesa: string;
  concentracion: string;
  presentacion: string;
  /** Ficha técnica del catálogo al generar el PDF. Ausente o `null` = no consta: el PDF lo marca con "—". */
  categoriaToxicologica?: string | null;
  antidoto?: string | null;
  periodoReingreso?: string | null;
  /**
   * Lo que el técnico registró en campo (inspección vinculada, GAF-108). Ausente o `null` = no consta (documento
   * sin inspección o dato no registrado): el PDF lo marca con "—".
   */
  lote?: string | null;
  /** AAAA-MM-DD */
  vencimiento?: string | null;
  /** Cantidad con su unidad, p. ej. "2.5 L". */
  cantidad?: string | null;
  zonas?: string | null;
}

export interface ServicioPdf {
  tipoServicio: string;
  frecuencia: string;
  areaTotalM2: number;
  areaTratarM2: number;
  /** Con inspección vinculada: los equipos usados, congelados al cierre. Sin inspección: los autorizados. */
  equipos: string[];
}

export interface PersonalPdf {
  nombre: string;
  /** Código del cargo (`TECNICO_OPERADOR`, `SUPERVISOR`...); el renderizador muestra su etiqueta. */
  cargo: string;
}

export interface InspeccionPdf {
  codigo: string;
  fechaEjecucion: string;
  horaInicio: string | null;
  horaFin: string | null;
}

export interface FotoPdf {
  imagen: Buffer;
  fecha: string;
  hora: string;
}

/** Todo lo que el renderizador necesita: datos ya resueltos, sin acceso a la base. */
export interface DatosInformePdf {
  documento: {
    id: string;
    tipo: string;
    codigo: string;
    numeroCorrelativo: number;
    estado: string;
    /** AAAA-MM-DD */
    fecha: string;
  };
  /** Datos de GAFER. Un campo sin configurar llega `null`: el PDF lo marca, no inventa. */
  empresa: EmpresaPdf;
  director: DirectorTecnicoPdf;
  cliente: ClientePdf;
  sede: SedePdf | null;
  servicios: ServicioPdf[];
  /**
   * Sección 3. Con inspección vinculada: los insumos aplicados, tal como quedaron congelados al cierre (GAF-107/108).
   * Sin inspección: los autorizados en los servicios activos del proyecto, sin repetir.
   */
  insumos: InsumoPdf[];
  personal: PersonalPdf[];
  /**
   * Sección 6 (GAF-109): los textos registrados en la inspección vinculada (acta DRT o formulario de campo), copiados
   * por valor del catálogo. Listas vacías si no hay inspección o no se registró nada: el PDF lo marca, no rellena.
   */
  observaciones: { observaciones: string[]; recomendaciones: string[] };
  inspeccion: InspeccionPdf | null;
  /** Quién aprobó el documento y cuándo (historial de transiciones), si consta. */
  aprobacion: AprobacionPdf | null;
  /**
   * Firma del responsable del cliente capturada en la app (PNG/JPEG). `null` = responsable no disponible
   * al momento del servicio (o firma aún no capturada): el PDF lo marca, nunca dibuja otra firma.
   */
  firmaCliente: Buffer | null;
  /**
   * Hasta 20 fotos (sección 7): las sincronizadas desde la app para la inspección del documento, en orden de captura.
   * Vacío si el documento no está vinculado a una inspección o no hay fotos utilizables.
   */
  fotos: FotoPdf[];
}

export interface PdfRendererPort {
  renderizar(datos: DatosInformePdf): Promise<Buffer>;
}
export const PDF_RENDERER = Symbol('PDF_RENDERER');

/** Lectura de todo lo que lleva el PDF (documento, cliente, sede, servicio, personal, empresa). */
export interface DocumentoPdfDatosPort {
  cargar(documentoId: string): Promise<DatosInformePdf | null>;
}
export const DOCUMENTO_PDF_DATOS = Symbol('DOCUMENTO_PDF_DATOS');

/** Almacenamiento de archivos (MinIO / S3). */
export interface AlmacenPdfPort {
  guardar(clave: string, contenido: Buffer): Promise<void>;
  /** `null` si el objeto no existe. */
  obtener(clave: string): Promise<Buffer | null>;
}
export const ALMACEN_PDF = Symbol('ALMACEN_PDF');

/** Cola de trabajos (Redis). Encolar puede fallar: quien llama debe dejar constancia del error. */
export interface ColaPdfPort {
  encolar(documentoId: string): Promise<void>;
}
export const COLA_PDF = Symbol('COLA_PDF');

export const COLA_GENERAR_PDF = 'generar-pdf';
export interface TrabajoGenerarPdf {
  documentoId: string;
}
