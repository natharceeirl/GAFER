import { ETIQUETAS_ESTADO_DOCUMENTO, type EstadoDocumento, type EventoAuditoriaListado } from '@gafer/contracts';
import { etiquetaCampo } from '../../documentos/model/edicion-contenido';

/** Nombres para mostrar del registro de auditoría (GAF-75). El código técnico queda en el detalle y en el CSV. */
export const NOMBRE_ROL_AUDITORIA: Record<string, string> = {
  ADMINISTRADOR: 'Administrador',
  SUPERVISOR: 'Supervisor',
  TECNICO_OPERADOR: 'Técnico Operador',
};

export const NOMBRE_MODULO: Record<string, string> = {
  MANTENIMIENTO: 'Mantenimiento',
  OPERACIONES: 'Operaciones',
  DOCUMENTOS: 'Documentos',
  CONFIGURACION: 'Configuración',
  PERSONAL: 'Personal',
  AUTH: 'Acceso',
  INVENTARIO: 'Inventario',
  AUDITORIA: 'Auditoría',
};

/** Todas las acciones que registra el API: `etiquetas.test.ts` falla si aparece una sin nombre. */
export const NOMBRE_ACCION: Record<string, string> = {
  // Clientes, sedes y servicios
  CREAR_CLIENTE: 'Creó un cliente',
  ACTUALIZAR_CLIENTE: 'Editó un cliente',
  ACTIVAR_CLIENTE: 'Activó un cliente',
  DESACTIVAR_CLIENTE: 'Desactivó un cliente',
  MARCAR_RECOMENDACION_CUMPLIDA: 'Marcó una recomendación como cumplida',
  REABRIR_RECOMENDACION: 'Reabrió una recomendación',
  CREAR_PROYECTO: 'Creó una sede',
  ACTUALIZAR_PROYECTO: 'Editó una sede',
  ACTIVAR_PROYECTO: 'Activó una sede',
  DESACTIVAR_PROYECTO: 'Desactivó una sede',
  CREAR_SERVICIO_CONTRATADO: 'Creó un servicio',
  ACTUALIZAR_SERVICIO_CONTRATADO: 'Editó un servicio',
  ACTIVAR_SERVICIO_CONTRATADO: 'Activó un servicio',
  DESACTIVAR_SERVICIO_CONTRATADO: 'Desactivó un servicio',
  CAMBIAR_ESTADO_TRABAJO_SERVICIO: 'Cambió el estado de trabajo de un servicio',
  REABRIR_SERVICIO: 'Reabrió un servicio',
  // Catálogos y personal
  CREAR_INSUMO: 'Creó un insumo',
  ACTUALIZAR_INSUMO: 'Editó un insumo',
  ACTIVAR_INSUMO: 'Activó un insumo',
  DESACTIVAR_INSUMO: 'Desactivó un insumo',
  CREAR_EQUIPO: 'Creó un equipo',
  ACTUALIZAR_EQUIPO: 'Editó un equipo',
  CAMBIAR_ESTADO_EQUIPO: 'Cambió el estado de un equipo',
  CREAR_PROVEEDOR: 'Creó un proveedor',
  ACTUALIZAR_PROVEEDOR: 'Editó un proveedor',
  ACTIVAR_PROVEEDOR: 'Activó un proveedor',
  DESACTIVAR_PROVEEDOR: 'Desactivó un proveedor',
  CREAR_PERSONAL: 'Registró a una persona',
  ACTUALIZAR_PERSONAL: 'Editó a una persona',
  ACTIVAR_PERSONAL: 'Activó a una persona',
  DESACTIVAR_PERSONAL: 'Desactivó a una persona',
  ASIGNAR_CLAVE_USUARIO: 'Asignó una clave de acceso',
  AGREGAR_ITEM_CATALOGO_TEXTO: 'Agregó un texto a un catálogo',
  ACTUALIZAR_CATALOGO_TEXTO: 'Editó un catálogo de texto',
  ACTUALIZAR_VINCULOS_CATALOGO_TEXTO: 'Cambió dónde se ofrecen los textos de un catálogo',
  ACTUALIZAR_ETIQUETAS_CATALOGO: 'Editó etiquetas de códigos',
  AGREGAR_OPCION_PERSONALIZADA: 'Agregó una opción personalizada',
  ACTUALIZAR_OPCION_PERSONALIZADA: 'Editó una opción personalizada',
  CREAR_CAMPO_PERSONALIZADO: 'Creó un campo del formulario',
  ACTUALIZAR_CAMPO_PERSONALIZADO: 'Editó un campo del formulario',
  ACTUALIZAR_CONFIGURACION_SISTEMA: 'Editó los datos de la empresa o la firma',
  // Inventario
  ENTRADA_STOCK: 'Registró una entrada de stock',
  UMBRAL_STOCK: 'Cambió el umbral mínimo de stock',
  // Visitas e inspecciones
  PROGRAMAR_VISITA: 'Programó una visita',
  ACTUALIZAR_VISITA: 'Editó una visita',
  CANCELAR_VISITA: 'Canceló una visita',
  CREAR_VISITA_ATENCION_EN_SEDE: 'Atendió una sede sin visita programada',
  SOLICITAR_CORRECCION: 'Solicitó corregir una inspección',
  // Documentos
  CREAR: 'Creó un documento',
  TRANSICION: 'Cambió el estado de un documento',
  CORREGIR_CONTENIDO: 'Corrigió el contenido de un documento',
  SELECCIONAR_CONTENIDO_PDF: 'Eligió anexos o fotografías del PDF',
  REABRIR_PARA_MODIFICAR: 'Reabrió un documento para modificarlo',
  REGENERAR_REPORTE: 'Actualizó un reporte con el mapa vigente',
  EMITIR_CERTIFICADO: 'Emitió un certificado',
  GENERAR_PDF: 'Pidió generar un PDF',
  DESCARGAR_PDF: 'Descargó un PDF',
  DESCARGAR_PDF_VERSION: 'Descargó una versión anterior de un PDF',
  PDF_INTEGRIDAD_FALLIDA: 'Intentó descargar un PDF que no coincide con el emitido',
  CONFIRMAR_CLAVE_FALLIDA: 'Falló al confirmar su contraseña',
  BLOQUEAR_CONFIRMACION_CLAVE: 'Quedó bloqueado por confirmar mal su contraseña',
  // Acceso y auditoría
  BLOQUEAR_LOGIN: 'Inicio de sesión bloqueado por intentos fallidos',
  EXPORTAR_AUDITORIA: 'Exportó el registro de auditoría',
};

/** Tipo de cada entidad, en minúsculas: Inventario escribe `INSUMO` y Mantenimiento `insumo`. */
export const NOMBRE_ENTIDAD: Record<string, string> = {
  cliente: 'Cliente',
  proyecto: 'Sede',
  servicio_contratado: 'Servicio',
  visita: 'Visita',
  inspeccion: 'Inspección',
  documento: 'Documento',
  insumo: 'Insumo',
  equipo: 'Equipo',
  proveedor: 'Proveedor',
  personal: 'Persona',
  catalogo_texto: 'Catálogo de texto',
  catalogo_etiquetas: 'Etiquetas de códigos',
  catalogo_personalizado: 'Opción personalizada',
  campo_personalizado: 'Campo del formulario',
  configuracion_sistema: 'Empresa y firma',
  auth_intentos_login: 'Inicio de sesión',
  auditoria_eventos: 'Registro de auditoría',
};

/** Entidades únicas: su ID (`global`, `exportacion`) no dice nada. */
const ENTIDADES_UNICAS = ['configuracion_sistema', 'auditoria_eventos'];

const NOMBRE_CAMPO: Record<string, string> = {
  activo: 'Activo',
  anexos: 'Anexos',
  antidoto: 'Antídoto',
  apellidos: 'Apellidos',
  areaTotalM2: 'Área total (m²)',
  areaTratarM2: 'Área a tratar (m²)',
  autorizadoPor: 'Autorizado por',
  bloque: 'Bloque',
  bloqueadoHasta: 'Bloqueado hasta',
  campo: 'Campo',
  camposExtra: 'Otros datos',
  cantidad: 'Cantidad',
  cargo: 'Cargo',
  categoriaToxicologica: 'Categoría toxicológica',
  cip: 'N° de CIP',
  claseUso: 'Clase de uso',
  claveAsignada: 'Clave asignada',
  clienteId: 'ID del cliente',
  codigo: 'Código',
  codigoCorto: 'Código corto',
  codigoInspeccion: 'Código de la inspección',
  codigoInterno: 'Código interno',
  concentracion: 'Concentración',
  contactoCargo: 'Cargo del contacto',
  contactoCorreo: 'Correo del contacto',
  contactoNombre: 'Nombre del contacto',
  contactoTelefono: 'Teléfono del contacto',
  creadoEn: 'Fecha de alta',
  cumplida: 'Cumplida',
  departamento: 'Departamento',
  detalle: 'Detalle',
  direccion: 'Dirección',
  direccionFiscal: 'Dirección fiscal',
  direccionSede: 'Dirección de la sede',
  director: 'Director Técnico',
  distrito: 'Distrito',
  dni: 'DNI',
  dniPersona: 'DNI de la persona',
  dosisEstandar: 'Dosis estándar',
  dosisReferencial: 'Dosis referencial',
  empresa: 'Datos de la empresa',
  equiposAutorizados: 'Equipos autorizados',
  estaciones: 'Estaciones',
  estado: 'Estado',
  estadoCampo: 'Estado en campo',
  estadoDocumento: 'Estado del documento',
  estadoOperativo: 'Estado operativo',
  estadoTrabajo: 'Estado de trabajo',
  etiqueta: 'Etiqueta',
  fecha: 'Fecha',
  fechaAdquisicion: 'Fecha de adquisición',
  fechaCumplimiento: 'Fecha de cumplimiento',
  fechaEmision: 'Fecha de emisión',
  fechaProgramada: 'Fecha programada',
  fechaServicio: 'Fecha del servicio',
  fechaVencimiento: 'Fecha de vencimiento',
  fechaVencimientoRegistro: 'Vencimiento del registro sanitario',
  fechaVisita: 'Fecha de la visita',
  fichaTecnicaKey: 'Archivo de la ficha técnica',
  filas: 'Filas exportadas',
  filtros: 'Filtros usados',
  firma: 'Firma',
  formulacion: 'Formulación',
  fotosSeleccionadas: 'Fotografías elegidas',
  frecuencia: 'Frecuencia',
  giroNegocio: 'Giro del negocio',
  grupoQuimico: 'Grupo químico',
  hallazgos: 'Hallazgos',
  hojaMsdsKey: 'Archivo de la hoja MSDS',
  hora: 'Hora',
  id: 'ID',
  incluidos: 'Incluidos',
  incluirLicenciaSanitaria: 'Incluir licencia sanitaria',
  informeCodigo: 'Código del informe',
  informeId: 'ID del informe',
  ingredientesActivos: 'Ingredientes activos',
  inspeccionId: 'ID de la inspección',
  insumoId: 'ID del insumo',
  insumosAutorizados: 'Insumos autorizados',
  intentosLoginReiniciados: 'Intentos de acceso reiniciados',
  items: 'Textos',
  lote: 'Lote',
  marcaModelo: 'Marca y modelo',
  marcadoPor: 'Marcado por',
  modoAccion: 'Modo de acción',
  moneda: 'Moneda',
  monto: 'Monto',
  montoPresupuestado: 'Monto presupuestado',
  motivo: 'Motivo',
  motivoCatalogo: 'Motivo del catálogo',
  nombre: 'Nombre',
  nombreComercial: 'Nombre comercial',
  nombres: 'Nombres',
  numeroCorrelativo: 'Número correlativo',
  observaciones: 'Observaciones',
  opciones: 'Opciones',
  orden: 'Orden',
  origen: 'Origen',
  parametros: 'Otros parámetros',
  pdfEstado: 'Estado del PDF',
  pdfSha256: 'Huella del PDF (SHA-256)',
  pdfStorageKey: 'Archivo del PDF',
  pdfVersion: 'Versión del PDF',
  periodoReingreso: 'Período de reingreso',
  personalId: 'ID de la persona',
  planos: 'Planos',
  presentacion: 'Presentación',
  presentacionesComerciales: 'Presentaciones comerciales',
  principioActivo: 'Principio activo',
  producto: 'Producto',
  proveedor: 'Proveedor',
  provincia: 'Provincia',
  proximoMantenimiento: 'Próximo mantenimiento',
  proyectoId: 'ID de la sede',
  razonSocial: 'Razón social',
  reapertura: 'Reapertura',
  recomendacion: 'Recomendación',
  registroDigesa: 'Registro DIGESA',
  requerido: 'Obligatorio',
  requiereCertificado: 'Requiere certificado',
  resolucionKey: 'Archivo de la resolución',
  resolucionRegistro: 'Resolución del registro',
  resolucionSanitaria: 'Resolución sanitaria',
  resolucionSanitariaKey: 'Archivo de la licencia sanitaria',
  rol: 'Rol',
  ruc: 'RUC',
  servicioId: 'ID del servicio',
  servicios: 'Servicios',
  sha256: 'Huella del archivo (SHA-256)',
  tecnicoTitularId: 'ID del técnico titular',
  telefono: 'Teléfono',
  tipo: 'Tipo',
  tipoServicio: 'Tipo de servicio',
  titularRegistro: 'Titular del registro',
  titulo: 'Título',
  ultimoMantenimiento: 'Último mantenimiento',
  umbralMinimo: 'Umbral mínimo',
  unidad: 'Unidad',
  unidadMedida: 'Unidad de medida',
  usuario: 'Usuario',
  valor: 'Valor',
  valorOriginal: 'Valor original',
  version: 'Versión',
  vigenciaDias: 'Vigencia (días)',
  vigenteHasta: 'Vigente hasta',
  vinculos: 'Dónde se ofrece cada texto',
  visitaId: 'ID de la visita',
};

/** Código sin nombre conocido, legible: `NUEVA_ACCION` y `nuevaAccion` → «Nueva accion». */
export function legible(codigo: string): string {
  const texto = codigo.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\s]+/g, ' ').trim().toLowerCase();
  return texto ? texto[0].toUpperCase() + texto.slice(1) : codigo;
}

const buscar = (nombres: Record<string, string>, clave: string) => (Object.hasOwn(nombres, clave) ? nombres[clave] : undefined);

export function nombreDe(nombres: Record<string, string>, valor: string): string {
  return buscar(nombres, valor.toUpperCase()) ?? valor;
}

export const nombreAccion = (accion: string): string => buscar(NOMBRE_ACCION, accion) ?? legible(accion);

export const nombreEntidad = (entidad: string): string => buscar(NOMBRE_ENTIDAD, entidad.toLowerCase()) ?? legible(entidad);

/** Nombre de un campo del evento; una corrección de documento trae su ruta (`insumos[0].lote`). */
export function nombreCampo(campo: string): string {
  const conocido = buscar(NOMBRE_CAMPO, campo);
  if (conocido) return conocido;
  const deDocumento = etiquetaCampo(campo);
  if (deDocumento !== campo) return deDocumento;
  // Una clave que no es un identificador (un ID, un texto del catálogo) ya es un dato: se deja como está.
  return /^[A-Za-z]+(?:_[A-Za-z]+)*$/.test(campo) ? legible(campo) : campo;
}

/** La acción en una frase; un cambio de estado de documento dice a cuál pasó. */
export function describirAccion(evento: Pick<EventoAuditoriaListado, 'accion' | 'payloadNuevo'>): string {
  const nombre = nombreAccion(evento.accion);
  const estado = evento.accion === 'TRANSICION' ? evento.payloadNuevo?.estado : undefined;
  return typeof estado === 'string' && Object.hasOwn(ETIQUETAS_ESTADO_DOCUMENTO, estado)
    ? `${nombre}: ${ETIQUETAS_ESTADO_DOCUMENTO[estado as EstadoDocumento]}`
    : nombre;
}

/** Nombre de la entidad del evento; si ya no existe, un ID corto (el completo está en el detalle). */
export function identidadEntidad(evento: Pick<EventoAuditoriaListado, 'entidad' | 'entidadId' | 'entidadNombre'>): string | null {
  if (evento.entidadNombre) return evento.entidadNombre;
  if (ENTIDADES_UNICAS.includes(evento.entidad.toLowerCase())) return null;
  return evento.entidadId.length > 12 ? `ID ${evento.entidadId.slice(0, 8)}…` : `ID ${evento.entidadId}`;
}
