import type { AccionCorrectivaPendiente } from '../reporte-roedores-programa';
import { TIPOS_ANEXO_INSUMO, type CertificadoSaneamiento, type ReporteRoedores, type TipoAnexoInsumo } from '@gafer/contracts';
import type { BloqueFormulario } from '@gafer/contracts';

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
  /** Resolución sanitaria vigente (configuración del sistema). Ausente o `null` = no configurada: el PDF lo marca. */
  resolucionSanitaria?: string | null;
  /**
   * Logo propio (PNG/JPEG) configurado en `configuracion_sistema.parametros.empresa.logo`, como data URL o clave de
   * almacenamiento. Ausente o `null` = no configurado: el worker usa el logo de GAFER que trae empaquetado.
   */
  logo?: Buffer | null;
}

/**
 * Certificado de saneamiento emitido sobre el informe. Si su PDF ya está emitido, el worker lo adjunta a los anexos del
 * informe (solo cuando el PDF del informe se genera después del certificado: un PDF ya emitido no se regenera).
 */
export interface CertificadoAnexoPdf {
  codigo: string;
  /** AAAA-MM-DD */
  vigenteHasta: string;
  /** Clave del PDF emitido del certificado; `null` si aún no se generó. */
  storageKey: string | null;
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
  /** Dosis aplicada en campo, congelada al cierre (p. ej. "10 ml/L"). */
  dosis?: string | null;
  /** AAAA-MM-DD */
  vencimiento?: string | null;
  /** Cantidad con su unidad, p. ej. "2.5 L". */
  cantidad?: string | null;
  zonas?: string | null;
}

export interface ServicioPdf {
  tipoServicio: string;
  frecuencia: string;
  areaTotalM2: number | null;
  areaTratarM2: number | null;
  /** Con inspección vinculada: los equipos usados, congelados al cierre. Sin inspección: los autorizados. */
  equipos: string[];
}

export interface PersonalPdf {
  nombre: string;
  /** Código del cargo (`TECNICO_OPERADOR`, `SUPERVISOR`...); el renderizador muestra su etiqueta. */
  cargo: string;
  /** DNI registrado en campo. Ausente si no se registró. */
  dni?: string;
  /** Rol en el servicio (`OPERADOR_TECNICO`, `SUPERVISOR_CAMPO`, `SUPERVISOR`). Ausente en cierres anteriores. */
  rol?: string;
}

/** Firma de un integrante del servicio (técnico encargado o supervisor de campo) tal como llegó en el registro. */
export interface FirmanteInterno {
  /** Data URL o clave de almacenamiento; `null` = no firmó. */
  firma: string | null;
  nombre: string | null;
  cargo: string | null;
}

/** Firma ya resuelta a imagen para el PDF. */
export interface FirmaInternaPdf {
  firma: Buffer | null;
  nombre: string | null;
  cargo: string | null;
}

export interface InspeccionPdf {
  codigo: string;
  fechaEjecucion: string;
  horaInicio: string | null;
  horaFin: string | null;
}

/** Conteos del acta DRT (control de roedores), tal como se registraron en campo. */
export interface ControlRoedoresPdf {
  /** Código de la actividad (`EVALUACION`, `INSTALACION`, `MONITOREO`, `EMERGENCIA`). */
  actividad: string | null;
  tipoCebo: string | null;
  cebosInstalados: number | null;
  cebosConsumidos: number | null;
  cebosRepuestos: number | null;
  tipoTrampa: string | null;
  trampasInstaladas: number | null;
  trampasActivadas: number | null;
  /** Códigos de especie (`R_RATTUS`, `R_NORVEGICUS`, `MUS_MUSCULUS`). */
  especies: string[];
  /** Descripción del cebo cuando el tipo es `OTRO`. */
  tipoCeboOtro?: string;
  /** Texto del tipo de cebo vigente al cierre de la inspección (§13). Ausente si no se resolvió. */
  tipoCeboEtiqueta?: string;
  componenteActivo?: string;
  /** Lotes del cebo con su vencimiento (hasta 2). Ausente en actas anteriores. */
  lotes?: Array<{ lote: string; vencimiento: string | null }>;
  /** Capturas por especie. Ausente en actas anteriores. */
  capturas?: Array<{ especie: string; cantidad: number }>;
}

/**
 * Lo registrado en campo en el último registro del servicio sincronizado (formulario de campo o acta DRT), copiado por
 * valor: método, condiciones, diagnóstico, acciones, conformidad y certificado. Lo no registrado llega `null` o vacío y
 * el PDF lo marca; nunca se completa con el catálogo actual.
 */
/** Trampas de luz o estaciones de insectos registradas en un servicio DSS. */
export interface DispositivosInsectosPdf {
  titulo: string;
  /** Una fila por dispositivo: código, ubicación, estado y capturas (texto; "—" lo pone el PDF si falta). */
  filas: Array<{ codigo: string | null; ubicacion: string | null; estado: string | null; capturas: number | null }>;
}

/**
 * Detalle propio del servicio (DSS, DSF, LRA, LTG) tal como se registró en campo: pares etiqueta/valor ya redactados
 * (solo los registrados) y, en DSS, las listas de trampas de luz y estaciones de insectos.
 */
export interface DetalleServicioPdf {
  tipo: 'DSS' | 'DSF' | 'LRA' | 'LTG';
  campos: Array<{ etiqueta: string; valor: string }>;
  dispositivos: DispositivosInsectosPdf[];
}

export interface RegistroServicioPdf {
  origen: 'CAMPO' | 'DRT';
  metodos: string[];
  condiciones: { temperatura: string | null; humedad: string | null; viento: string | null };
  diagnostico: {
    estadoGeneral: string | null;
    nivelInfestacion: string | null;
    /** §4.12 — ausente si no se registró. */
    tipoInfestacion?: string | null;
    hallazgos: string[];
    /** §4.12 — hallazgos asociados a una zona; ausente si no se registró ninguno. */
    hallazgosZona?: Array<{ hallazgo: string; zona: string }>;
    detalle: string | null;
  };
  acciones: string[];
  /** §4.5 — campos agregados por el Administrador, con la etiqueta congelada y el valor ya redactado. */
  camposPersonalizados?: Array<{ bloque: BloqueFormulario; etiqueta: string; valor: string }>;
  /** Área tratada declarada en el acta (m²). */
  areaTratadaM2: number | null;
  controlRoedores: ControlRoedoresPdf | null;
  conformidad: {
    nombre: string | null;
    cargo: string | null;
    responsableNoDisponible: boolean;
    motivo: string | null;
    /** Fecha y hora ISO de la firma del cliente. Ausente si la app no la envió. */
    firmadoEn?: string;
  };
  /** Áreas atendidas declaradas en la cabecera. Ausente si no se registraron. */
  areas?: string;
  /** `entregado`: respuesta "¿Se entregó el certificado?" del acta; `null`/ausente = no se respondió. */
  certificado: { numero: string | null; vencimiento: string | null; entregado?: boolean | null };
  /** Detalle propio del servicio de campo. Ausente o `null` = no aplica o no se registró. */
  detalle?: DetalleServicioPdf | null;
}

export interface FotoPdf {
  imagen: Buffer;
  fecha: string;
  hora: string;
}

/** Documentos de la biblioteca de anexos de un insumo, en el orden en que se adjuntan al PDF (GAF-50). */
export { TIPOS_ANEXO_INSUMO, type TipoAnexoInsumo };

/** Un insumo consumido en el servicio y las claves de sus anexos en el almacenamiento. */
export interface AnexoInsumoPdf {
  producto: string;
  registroDigesa: string;
  /** Clave del PDF por tipo; `null` = el insumo no tiene ese archivo registrado. */
  claves: Record<TipoAnexoInsumo, string | null>;
  /**
   * Spec §9: anexos disponibles que el Administrador o el Supervisor quitó del PDF de este informe. El índice los marca
   * como no incluidos y no se adjuntan. Ausente = se adjuntan todos los disponibles.
   */
  excluidos?: TipoAnexoInsumo[];
}

/**
 * Anexos que se adjuntan al final del PDF (decisión C14): los de los insumos consumidos en la inspección vinculada,
 * con las claves congeladas al cierre. Un documento sin inspección no adjunta anexos de insumos.
 */
export interface AnexosPdf {
  conInspeccion: boolean;
  insumos: AnexoInsumoPdf[];
  /** Clave del PDF original de GAFER en `configuracion_sistema.parametros.empresa.resolucionSanitariaKey`. */
  resolucionSanitariaKey?: string | null;
}

/** Todo lo que el renderizador necesita: datos ya resueltos, sin acceso a la base. */
export interface DatosInformePdf {
  documento: {
    id: string;
    tipo: string;
    codigo: string;
    /** `null` si el documento aún no se aprueba (el PDF definitivo solo se genera aprobado, ya con número). */
    numeroCorrelativo: number | null;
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
  /**
   * D2b: el técnico declaró al cerrar que la visita fue sin aplicación de productos. Con `insumos` vacío y sin esta
   * declaración el PDF dice «Sin información registrada»: pudo aplicarse producto sin que conste.
   */
  sinAplicacion?: boolean;
  personal: PersonalPdf[];
  /**
   * Sección 6 (GAF-109): los textos registrados en la inspección vinculada (acta DRT o formulario de campo), copiados
   * por valor del catálogo. Listas vacías si no hay inspección o no se registró nada: el PDF lo marca, no rellena.
   */
  observaciones: { observaciones: string[]; recomendaciones: string[]; observacionesCliente?: string };
  inspeccion: InspeccionPdf | null;
  /** Registro del servicio de la inspección vinculada. Ausente o `null` = sin inspección o sin registro sincronizado. */
  registro?: RegistroServicioPdf | null;
  /** Quién aprobó el documento y cuándo (historial de transiciones), si consta. */
  aprobacion: AprobacionPdf | null;
  /**
   * Firma del responsable del cliente capturada en la app (PNG/JPEG). `null` = responsable no disponible
   * al momento del servicio (o firma aún no capturada): el PDF lo marca, nunca dibuja otra firma.
   */
  firmaCliente: Buffer | null;
  /** Firmas del técnico encargado y del supervisor de campo capturadas en la app. Ausente o `null` = no constan. */
  firmasInternas?: { tecnico: FirmaInternaPdf | null; supervisor: FirmaInternaPdf | null };
  /**
   * Hasta 20 fotos (panel fotográfico, 4 por hoja): las elegidas en la revisión, en su orden, o, si no se eligieron,
   * las primeras por orden de captura. Vacío si el documento no está vinculado a una inspección o no hay fotos utilizables.
   */
  fotos: FotoPdf[];
  /**
   * Spec §6.1: de dónde salen las fotos del panel, para que el PDF lo diga sin inventar. `SELECCION`: elegidas por el
   * Administrador o el Supervisor antes de aprobar; `CAPTURA`: las primeras por orden de captura. Ausente = `CAPTURA`.
   */
  origenFotos?: 'SELECCION' | 'CAPTURA';
  /** Fotos registradas en la inspección (todas, elegidas o no). Ausente = no consta. */
  fotosRegistradas?: number;
  /**
   * GAF-39: fotos que la sincronización registró pero cuyo archivo aún no llegó al almacenamiento. La aprobación se
   * bloquea mientras haya alguna, así que en un PDF aprobado es 0; si aun así llega uno (PDF regenerado de un documento
   * aprobado antes de esta regla), el PDF lo dice ("foto pendiente") en vez de omitirlas en silencio. Ausente = 0.
   */
  fotosPendientes?: number;
  /** Biblioteca de anexos (GAF-50): solo claves; el worker lee los archivos y los une al final del PDF. */
  anexos: AnexosPdf;
  /**
   * GAF-63: datos congelados del Reporte de Inspección de Roedores. Solo los documentos REPORTE creados desde el mapa
   * murino los tienen; con ellos el worker dibuja el reporte de roedores en vez del informe de servicio.
   */
  reporteRoedores?: ReporteRoedores | null;
  /**
   * GAF-63 / GAF-101: bytes (PNG/JPEG, hasta 10 MB) de la imagen de fondo de cada plano del reporte de roedores, por
   * `planoId`, leídos con la clave congelada en el reporte. Un plano con imagen congelada que no figura aquí (archivo
   * ausente o ilegible) se dibuja sobre la cuadrícula con la nota "Imagen del plano no disponible".
   */
  imagenesPlanos?: Record<string, Buffer>;
  /** Spec §10.2 (mapa comparativo): bytes de la imagen de cada plano en su visita anterior, por `planoId`. */
  imagenesPlanosAnteriores?: Record<string, Buffer>;
  /**
   * Spec §10.2: acciones correctivas pendientes del cliente (recomendaciones de la visita ya dadas en visitas anteriores
   * del programa; ver `accionesCorrectivasPendientes`). Solo en el reporte de roedores.
   */
  accionesPendientes?: AccionCorrectivaPendiente[];
  /**
   * Datos congelados del Certificado de Saneamiento Ambiental. Solo los documentos CERTIFICADO los tienen; con ellos el
   * worker dibuja el certificado (una hoja) en vez del informe.
   */
  certificado?: CertificadoSaneamiento | null;
  /** Solo en un INFORME: su certificado de saneamiento, si ya se emitió. Ausente o `null` = sin certificado. */
  certificadoAnexo?: CertificadoAnexoPdf | null;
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

/** Resultado de leer un anexo con un tope de bytes. */
export type LecturaAnexo =
  | { estado: 'LEIDO'; contenido: Buffer }
  | { estado: 'NO_EXISTE' }
  /** El archivo supera el tope pedido: no se termina de descargar. */
  | { estado: 'EXCEDE_LIMITE' };

/**
 * Lectura de los anexos de insumos (fichas técnicas, MSDS, resoluciones). Lee por partes y corta apenas el archivo
 * supera `maxBytes`, para que un archivo enorme no llene la memoria del worker. Un error del almacenamiento que no sea
 * "no existe" se propaga: la cola reintenta en vez de emitir un PDF inmutable sin anexos por una caída pasajera.
 */
export interface LectorAnexosPort {
  leer(clave: string, maxBytes: number): Promise<LecturaAnexo>;
}
export const LECTOR_ANEXOS = Symbol('LECTOR_ANEXOS');

/** Cola de trabajos (Redis). Encolar puede fallar: quien llama debe dejar constancia del error. */
export interface ColaPdfPort {
  encolar(documentoId: string): Promise<void>;
}
export const COLA_PDF = Symbol('COLA_PDF');

export const COLA_GENERAR_PDF = 'generar-pdf';
export interface TrabajoGenerarPdf {
  documentoId: string;
}
