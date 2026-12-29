import { Generated, ColumnType, RawBuilder } from 'kysely';

import type {
  CargoPersonal,
  CategoriaToxicologica,
  EstadoActivoInactivo,
  EstadoDocumento,
  EstadoInspeccion,
  EstadoOperativoEquipo,
  EstadoTrabajo,
  FrecuenciaServicio,
  IngredienteActivo,
  TipoDispositivo,
  Moneda,
  PresentacionInsumo,
  TipoEquipo,
  TipoServicio,
  UnidadMedidaInsumo,
} from '@gafer/contracts';

export type {
  CargoPersonal,
  EstadoDocumento,
  EstadoInspeccion,
  EstadoOperativoEquipo,
  FrecuenciaServicio,
  Moneda,
  PresentacionInsumo,
  TipoEquipo,
  TipoServicio,
  UnidadMedidaInsumo,
};
export type EstadoGeneral = EstadoActivoInactivo;

export interface ClientesTable {
  id: Generated<string>;
  razon_social: string;
  ruc: string;
  codigo_corto: string;
  direccion_fiscal: string;
  giro_negocio: string;
  contacto_nombre: string;
  contacto_cargo: string;
  contacto_telefono: string;
  contacto_correo: string;
  estado: Generated<EstadoGeneral>;
  campos_extra: ColumnType<Record<string, unknown>, string, string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ProyectosTable {
  id: Generated<string>;
  cliente_id: string;
  nombre: string;
  direccion_sede: string;
  distrito: string;
  provincia: string;
  departamento: string;
  contacto_nombre: string;
  contacto_cargo: string;
  contacto_telefono: string;
  estado: Generated<EstadoGeneral>;
  observaciones: string | null;
  monto_presupuestado: ColumnType<number | null, string | number | null, string | number | null>;
  moneda: ColumnType<Moneda | null, Moneda | null, Moneda | null>;
  /** Spec §7.1 (migración 032): DNI de la persona natural en las sedes del cliente VARIOS. */
  dni_persona: ColumnType<string | null, string | null | undefined, string | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ServiciosContratadosTable {
  id: Generated<string>;
  proyecto_id: string;
  tipo_servicio: TipoServicio;
  frecuencia: FrecuenciaServicio;
  area_total_m2: ColumnType<number | string | null, number | string | null, number | string | null>;
  area_tratar_m2: ColumnType<number | string | null, number | string | null, number | string | null>;
  insumos_autorizados: ColumnType<string[], string, string>;
  equipos_autorizados: ColumnType<string[], string, string>;
  dosis_referencial: ColumnType<Record<string, string>, string, string>;
  requiere_certificado: Generated<boolean>;
  vigencia_dias: number | null;
  estado: Generated<EstadoGeneral>;
  monto: ColumnType<number | null, string | number | null, string | number | null>;
  moneda: ColumnType<Moneda | null, Moneda | null, Moneda | null>;
  /** GAF-99 (migración 004): estado del trabajo, aparte de la baja lógica. */
  estado_trabajo: Generated<EstadoTrabajo>;
  /** Spec §7.3 (migración 031): observaciones del servicio, visibles para el técnico. */
  observaciones: ColumnType<string | null, string | null | undefined, string | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface InsumosTable {
  id: Generated<string>;
  nombre_comercial: string;
  principio_activo: string;
  presentacion: PresentacionInsumo;
  unidad_medida: UnidadMedidaInsumo;
  registro_digesa: string;
  concentracion: string;
  dosis_estandar: string;
  ficha_tecnica_key: string;
  hoja_msds_key: string;
  resolucion_key: string | null;
  proveedor: string | null;
  // Ficha técnica y registro sanitario (010): todo opcional.
  resolucion_registro: ColumnType<string | null, string | null | undefined, string | null>;
  /** DATE como 'AAAA-MM-DD' (parser OID 1082). */
  fecha_vencimiento_registro: ColumnType<string | null, string | null | undefined, string | null>;
  categoria_toxicologica: ColumnType<CategoriaToxicologica | null, CategoriaToxicologica | null | undefined, CategoriaToxicologica | null>;
  antidoto: ColumnType<string | null, string | null | undefined, string | null>;
  periodo_reingreso: ColumnType<string | null, string | null | undefined, string | null>;
  ingredientes_activos: ColumnType<IngredienteActivo[], string | undefined, string>;
  formulacion: ColumnType<string | null, string | null | undefined, string | null>;
  grupo_quimico: ColumnType<string | null, string | null | undefined, string | null>;
  modo_accion: ColumnType<string | null, string | null | undefined, string | null>;
  clase_uso: ColumnType<string | null, string | null | undefined, string | null>;
  titular_registro: ColumnType<string | null, string | null | undefined, string | null>;
  presentaciones_comerciales: ColumnType<string[], string | undefined, string>;
  estado: Generated<EstadoGeneral>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface EquiposTable {
  id: Generated<string>;
  codigo_interno: string;
  nombre: string;
  tipo: TipoEquipo;
  marca_modelo: string | null;
  estado_operativo: Generated<EstadoOperativoEquipo>;
  fecha_adquisicion: string | null;
  ultimo_mantenimiento: string | null;
  proximo_mantenimiento: string | null;
  /** Spec §7.5 (migración 031). */
  observaciones: ColumnType<string | null, string | null | undefined, string | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

/** Proveedores de insumos (migración 043). Los movimientos guardan el nombre, no la referencia. */
export interface ProveedoresTable {
  id: Generated<string>;
  razon_social: string;
  ruc: string | null;
  contacto_nombre: string | null;
  contacto_telefono: string | null;
  contacto_correo: string | null;
  estado: Generated<EstadoActivoInactivo>;
  created_at: Generated<Date>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export interface PersonalTable {
  id: Generated<string>;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: CargoPersonal;
  telefono: string;
  usuario: string | null;
  /** Hash scrypt de la clave; nulo mientras la persona no tenga clave y, por tanto, no pueda iniciar sesión. */
  clave_hash: string | null;
  estado: Generated<EstadoGeneral>;
  /** Fecha desde la cual son válidas las sesiones JWT (se actualiza al cambiar clave o revocar). */
  sesion_valida_desde: Generated<Date | null>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface InspeccionesTable {
  id: Generated<string>;
  servicio_id: string;
  /** Visita programada a la que pertenece (columna de la migración 001; opcional al insertar). */
  visita_id: ColumnType<string | null, string | null | undefined, string | null | undefined>;
  codigo_inspeccion: string;
  estado: Generated<EstadoInspeccion>;
  version_sync: Generated<number>;
  fecha_ejecucion: string;
  hora_inicio: string | null;
  hora_fin: string | null;
  tecnicos_participantes: ColumnType<Array<{ id: string; nombre: string }>, string, string>;
  snapshot_catalogos: ColumnType<Record<string, unknown>, string, string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface InspeccionesAuditoriaTable {
  id: Generated<string>;
  inspeccion_id: string;
  actor_id: string;
  accion: string;
  payload_anterior: ColumnType<Record<string, unknown> | null, string | null, string | null>;
  payload_nuevo: ColumnType<Record<string, unknown> | null, string | null, string | null>;
  server_received_at: Generated<Date>;
}

export interface InspeccionesEvidenciasTable {
  id: string;
  inspeccion_id: string;
  tipo: 'PHOTO' | 'SIGNATURE' | 'PLAN';
  storage_key: string;
  sha256: string;
  size_bytes: number;
  mime_type: string;
  capturada_en: ColumnType<Date, string, string>;
  actor_id: string | null;
  operation_id: string;
  /** GAF-39 (migración 016): cuándo comprobó el servidor que el archivo existe; `null` = pendiente. */
  recibida_en: ColumnType<Date | null, Date | null | undefined, Date | null>;
  created_at: Generated<Date>;
}

export interface CatalogosTextoTable {
  id: string;
  titulo: string;
  items: ColumnType<string[], string, string>;
  solo_administrador: Generated<boolean>;
  /** Migración 034: vínculos por item (servicios y hallazgos). */
  vinculos: ColumnType<Record<string, unknown>, string | undefined, string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

/** Migración 034: etiquetas editables de códigos fijos. */
export interface CatalogosEtiquetasTable {
  id: string;
  titulo: string;
  opciones: ColumnType<Array<{ codigo: string; etiqueta: string }>, string, string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

/** Migración 035: campos que el Administrador agrega a un bloque del formulario de campo. */
export interface CamposPersonalizadosTable {
  id: string;
  tipo_servicio: string | null;
  bloque: string;
  etiqueta: string;
  tipo: string;
  requerido: boolean;
  opciones: ColumnType<string[], string, string>;
  orden: number;
  activo: boolean;
  created_at: Generated<Date>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export interface ConfiguracionSistemaTable {
  id: Generated<string>;
  director_nombre: Generated<string>;
  director_cip: Generated<string>;
  director_firma: string | null;
  resolucion_sanitaria: Generated<string>;
  parametros: ColumnType<Record<string, unknown>, string, string>;
  actualizado_por: string | null;
  updated_at: Generated<Date>;
}

export interface AuditoriaEventosTable {
  id: Generated<string>;
  actor_id: string | null;
  actor_usuario: string;
  actor_rol: string;
  modulo: string;
  accion: string;
  entidad: string;
  entidad_id: string;
  payload_anterior: ColumnType<Record<string, unknown> | null, string | null, string | null>;
  payload_nuevo: ColumnType<Record<string, unknown> | null, string | null, string | null>;
  detalles: ColumnType<Record<string, unknown>, string, string>;
  created_at: Generated<Date>;
}

export type TipoDocumentoDb = 'INFORME' | 'REPORTE' | 'CERTIFICADO';

export interface DocumentosTable {
  id: string;
  informe_certificado_id: Generated<string | null>;
  cliente_id: string;
  proyecto_id: string | null;
  inspeccion_id: string | null;
  tipo: TipoDocumentoDb;
  /** Migración 026: NULL hasta que el documento se aprueba (el certificado se numera al emitirse). */
  codigo: string | null;
  numero_correlativo: number | null;
  estado: Generated<EstadoDocumento>;
  fecha: ColumnType<Date, Date | RawBuilder<Date>, Date>;
  creado_por_id: string | null;
  creado_por_usuario: string | null;
  /** Firma del responsable del cliente (data URL o clave de almacenamiento); '' = no disponible. */
  firma_cliente: ColumnType<string, never, string>;
  /** Firma del Director Técnico fijada en el documento; si es nula se usa la de Mantenimiento. */
  firma_director: ColumnType<string | null, never, string | null>;
  /** GAF-54 (migración 006): generación asíncrona del PDF. */
  pdf_estado: ColumnType<'PENDIENTE' | 'GENERANDO' | 'GENERADO' | 'ERROR' | null, never, 'PENDIENTE' | 'GENERANDO' | 'GENERADO' | 'ERROR' | null>;
  pdf_storage_key: ColumnType<string | null, never, string | null>;
  pdf_generado_at: ColumnType<Date | null, never, Date | null>;
  pdf_error: ColumnType<string | null, never, string | null>;
  pdf_intentos: ColumnType<number, never, number>;
  /** GAF-56 (migración 007): huella SHA-256 (hex) del PDF emitido. */
  pdf_sha256: ColumnType<string | null, never, string | null>;
  /** GAF-51 (migración 014): versión del PDF vigente; sube al reabrir un documento con PDF emitido. */
  pdf_version: ColumnType<number, never, number>;
  created_at: Generated<Date>;
  updated_at: ColumnType<Date, Date | RawBuilder<Date> | undefined, Date | RawBuilder<Date>>;
}

export interface DocumentosTransicionesTable {
  id: Generated<string>;
  documento_id: string;
  estado_anterior: EstadoDocumento | null;
  estado_nuevo: EstadoDocumento;
  actor_id: string | null;
  actor_usuario: string;
  actor_rol: string;
  motivo: string | null;
  /** Spec §7.7 (migración 033): motivo predefinido de una reapertura; `motivo` lleva el texto completo. */
  motivo_catalogo: ColumnType<string | null, string | null | undefined, string | null>;
  created_at: Generated<Date>;
}

/** GAF-51 (migración 014): PDF anteriores de un documento reabierto. Las filas no se modifican ni se borran. */
export interface DocumentosVersionesPdfTable {
  id: Generated<string>;
  documento_id: string;
  version: number;
  storage_key: string;
  sha256: string;
  generado_at: Date | null;
  aprobado_por_usuario: string | null;
  aprobado_por_rol: string | null;
  reemplazado_por_id: string | null;
  reemplazado_por_usuario: string;
  reemplazado_por_rol: string;
  motivo: string;
  created_at: Generated<Date>;
}

/** Migración 027: correcciones del contenido de un informe antes de aprobarlo (Spec §4, §8.3). */
export interface DocumentosContenidoCorregidoTable {
  documento_id: string;
  correcciones: ColumnType<Record<string, unknown>, string, string>;
  version: number;
  actualizado_por_usuario: string;
  updated_at: ColumnType<Date, Date | RawBuilder<Date> | undefined, Date | RawBuilder<Date>>;
}

/** Spec §4, §6.1, §9: anexos y fotografías elegidos para el PDF del informe (029). */
export interface DocumentosSeleccionPdfTable {
  documento_id: string;
  anexos_excluidos: ColumnType<Record<string, string[]>, string, string>;
  /** `null` = las primeras 20 fotografías por orden de captura. */
  fotos: ColumnType<string[] | null, string | null, string | null>;
  /** 041: false excluye la licencia sanitaria del PDF (antes, clave reservada de `anexos_excluidos`). */
  incluir_licencia_sanitaria: ColumnType<boolean, boolean | undefined, boolean>;
  version: number;
  actualizado_por_usuario: string;
  updated_at: ColumnType<Date, Date | RawBuilder<Date> | undefined, Date | RawBuilder<Date>>;
}

/** NUMERIC llega de `pg` como texto (sin pérdida de precisión); se convierte en el adapter. */
type Numerico = ColumnType<string, string | number, never>;
type NumericoNulo = ColumnType<string | null, string | number | null, never>;

/** Kardex de inventario (018): solo se insertan filas; un trigger impide modificarlas o borrarlas. */
export interface InventarioMovimientosTable {
  id: Generated<string>;
  insumo_id: string;
  tipo: 'ENTRADA' | 'CONSUMO' | 'AJUSTE_CONSUMO' | 'AJUSTE';
  cantidad: Numerico;
  unidad: UnidadMedidaInsumo;
  cantidad_registrada: NumericoNulo;
  unidad_registrada: string | null;
  lote: string | null;
  proveedor: string | null;
  fecha: ColumnType<string, string | undefined, never>;
  fecha_vencimiento: ColumnType<string | null, string | null | undefined, never>;
  inspeccion_id: string | null;
  actor_id: string | null;
  actor_usuario: string | null;
  actor_rol: string | null;
  created_at: Generated<Date>;
}

export interface InventarioUmbralesTable {
  insumo_id: string;
  umbral_minimo: ColumnType<string, string | number, string | number>;
  updated_at: ColumnType<Date, Date | undefined, Date>;
}

export interface InventarioConsumosPendientesTable {
  id: Generated<string>;
  inspeccion_id: string;
  insumo_id: string;
  lote: string | null;
  cantidad_registrada: Numerico;
  unidad_registrada: string | null;
  motivo: string;
  created_at: Generated<Date>;
}

/**
 * GAF-63 (migración 019): datos del Reporte de Inspección de Roedores, congelados al crear el documento. El JSON sigue
 * `ReporteRoedoresSchema` (@gafer/contracts). Las filas no se modifican ni se borran.
 */
export interface ReportesRoedoresTable {
  documento_id: string;
  proyecto_id: string;
  visita_id: string;
  datos: ColumnType<unknown, string, never>;
  created_at: Generated<Date>;
}

/** Migración 036: cada regeneración del reporte de roedores (spec §4) agrega una versión; ninguna se modifica. */
export interface ReportesRoedoresVersionesTable {
  documento_id: string;
  version: number;
  datos: ColumnType<unknown, string, never>;
  actor_id: ColumnType<string | null, string | null | RawBuilder<string>, never>;
  actor_usuario: string;
  created_at: Generated<Date>;
}

/**
 * Migración 023: Certificado de Saneamiento Ambiental emitido sobre un INFORME (uno por informe), con sus datos
 * congelados al emitirlo. El JSON sigue `CertificadoSaneamientoSchema` (@gafer/contracts). Las filas no se modifican ni
 * se borran.
 */
export interface CertificadosSaneamientoTable {
  documento_id: string;
  informe_id: string;
  inspeccion_id: string;
  servicio_id: string;
  fecha_servicio: ColumnType<Date, string, never>;
  vigencia_dias: number;
  vigente_hasta: ColumnType<Date, string, never>;
  /** Ingresada al emitir (029); `null` en certificados anteriores (su fecha de emisión está en `datos`). */
  fecha_emision: ColumnType<Date | null, string | null | undefined, never>;
  datos: ColumnType<unknown, string, never>;
  created_at: Generated<Date>;
}

export interface CorrelativosTable {
  cliente_id: string;
  tipo: TipoDocumentoDb;
  ultimo_numero: number;
  updated_at: Generated<Date>;
}

export interface CorrelativosGlobalesTable {
  tipo: 'CERTIFICADO';
  ultimo_numero: number;
  updated_at: Generated<Date>;
}

export interface VisitasTable {
  id: Generated<string>;
  cliente_id: string;
  proyecto_id: string;
  servicio_id: string;
  tecnico_titular_id: string | null;
  fecha: ColumnType<Date, string, string>;
  hora: string;
  estado_campo: Generated<'PENDIENTE' | 'EN_CURSO' | 'EN_REVISION'>;
  /** GAF-114 (migración 021): ATENCION_EN_SEDE si la creó el servidor por una atención sin visita programada. */
  origen: Generated<'PROGRAMADA' | 'ATENCION_EN_SEDE'>;
  observaciones: Generated<string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PlanosTable {
  id: Generated<string>;
  proyecto_id: string;
  nombre: string;
  puntos: ColumnType<unknown, string, string>;
  cerrado: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface MapaEstacionesTable {
  id: string;
  plano_id: string;
  numero: number;
  tipo_estacion: 'CEBO_RATICIDA' | 'TRAMPA_MECANICA';
  /** GAF-102 (022): tipo con que se registró la estación. */
  tipo_dispositivo: TipoDispositivo;
  created_at: Generated<Date>;
}

export interface MapaVisitaEstacionesTable {
  visita_id: string;
  estacion_id: string;
  plano_id: string;
  pos_x: number;
  pos_y: number;
  instalada: boolean;
  reubicada_desde_x: number | null;
  reubicada_desde_y: number | null;
  inspeccion: ColumnType<unknown, string | null, string | null>;
  /** GAF-102 (022): tipo de dispositivo en esa visita; NULL en las filas anteriores (vale el de la estación). */
  tipo_dispositivo: TipoDispositivo | null;
  created_at: Generated<Date>;
}

export interface MapaSyncInspeccionesTable {
  inspeccion_id: string;
  visita_id: string | null;
  estado: 'ACTUALIZADO' | 'PENDIENTE' | 'SIN_ESTACIONES';
  planos: ColumnType<unknown, string, string>;
  motivos: ColumnType<unknown, string, string>;
  updated_at: Generated<Date>;
}

export interface PlanosImagenesTable {
  plano_id: string;
  version: number;
  storage_key: string;
  content_type: 'image/png' | 'image/jpeg';
  tamano_bytes: number;
  vigente_desde: ColumnType<Date, string, string>;
  subida_por: string;
  created_at: Generated<Date>;
}

export interface PlanosImagenUbicacionesTable {
  plano_id: string;
  version: number;
  estacion_id: string;
  x: number;
  y: number;
  updated_at: Generated<Date>;
}

export interface IntentosLoginTable {
  usuario_hash: string;
  fallos: Generated<number>;
  bloqueado_hasta: Date | null;
  ultimo_intento_en: Generated<Date>;
}

export interface GaferDatabase {
  auth_intentos_login: IntentosLoginTable;
  visitas: VisitasTable;
  planos: PlanosTable;
  planos_imagenes: PlanosImagenesTable;
  planos_imagen_ubicaciones: PlanosImagenUbicacionesTable;
  mapa_estaciones: MapaEstacionesTable;
  mapa_visita_estaciones: MapaVisitaEstacionesTable;
  mapa_sync_inspecciones: MapaSyncInspeccionesTable;
  clientes: ClientesTable;
  proyectos: ProyectosTable;
  servicios_contratados: ServiciosContratadosTable;
  insumos: InsumosTable;
  equipos: EquiposTable;
  proveedores: ProveedoresTable;
  personal: PersonalTable;
  inspecciones: InspeccionesTable;
  inspecciones_auditoria: InspeccionesAuditoriaTable;
  inspecciones_evidencias: InspeccionesEvidenciasTable;
  catalogos_texto: CatalogosTextoTable;
  catalogos_etiquetas: CatalogosEtiquetasTable;
  campos_personalizados: CamposPersonalizadosTable;
  configuracion_sistema: ConfiguracionSistemaTable;
  auditoria_eventos: AuditoriaEventosTable;
  documentos: DocumentosTable;
  documentos_transiciones: DocumentosTransicionesTable;
  documentos_versiones_pdf: DocumentosVersionesPdfTable;
  documentos_contenido_corregido: DocumentosContenidoCorregidoTable;
  documentos_seleccion_pdf: DocumentosSeleccionPdfTable;
  inventario_movimientos: InventarioMovimientosTable;
  inventario_umbrales: InventarioUmbralesTable;
  inventario_consumos_pendientes: InventarioConsumosPendientesTable;
  reportes_roedores: ReportesRoedoresTable;
  reportes_roedores_versiones: ReportesRoedoresVersionesTable;
  certificados_saneamiento: CertificadosSaneamientoTable;
  correlativos: CorrelativosTable;
  correlativos_globales: CorrelativosGlobalesTable;
}
