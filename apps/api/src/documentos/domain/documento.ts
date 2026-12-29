import { ETIQUETAS_ESTADO_DOCUMENTO } from '@gafer/contracts';
import type { TipoDocumento } from './ports/numerador-correlativo.port';

export type EstadoDocumento =
  | 'BORRADOR'
  | 'CERRADO'
  | 'ENVIADO_A_REVISION'
  | 'OBSERVADO'
  | 'APROBADO'
  | 'ENVIADO'
  | 'ANULADO';

const TRANSICIONES_PERMITIDAS: Record<EstadoDocumento, EstadoDocumento[]> = {
  BORRADOR: ['CERRADO'],
  CERRADO: ['ENVIADO_A_REVISION'],
  ENVIADO_A_REVISION: ['OBSERVADO', 'APROBADO'],
  OBSERVADO: ['ENVIADO_A_REVISION', 'ANULADO'],
  APROBADO: ['ENVIADO'],
  ENVIADO: [],
  ANULADO: [],
};

export class AnulacionNoPermitidaError extends Error {}

/** Falta el motivo que exige la transición (observar). La capa HTTP lo traduce a 400. */
export class MotivoObligatorioError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'MotivoObligatorioError';
  }
}

/** El documento no está en un estado que admita la reapertura (solo APROBADO o ENVIADO). La capa HTTP responde 409. */
export class ReaperturaNoPermitidaError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ReaperturaNoPermitidaError';
  }
}

/** El PDF se está generando: reabrir ahora dejaría un trabajo en curso sobre un documento observado. 409. */
export class PdfEnCursoError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'PdfEnCursoError';
  }
}

/** El reporte no se puede regenerar (otro tipo, o ya aprobado, enviado o anulado). La capa HTTP responde 409. */
export class RegeneracionNoPermitidaError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'RegeneracionNoPermitidaError';
  }
}

/** Spec §4: el reporte se corrige (regenera) antes de la aprobación: en revisión u observado. */
export const ESTADOS_REPORTE_REGENERABLE: readonly EstadoDocumento[] = ['ENVIADO_A_REVISION', 'OBSERVADO'];

export const MOTIVO_REGENERACION_REPORTE = 'Reporte regenerado con los datos actuales del mapa murino';

/** Estados desde los que el Administrador puede reabrir un documento para modificarlo (GAF-51, decisión C4). */
export const ESTADOS_REABRIBLES: readonly EstadoDocumento[] = ['APROBADO', 'ENVIADO'];

/** Quién ejecuta una acción sobre el documento (sale del token de la sesión). */
export interface ActorDocumento {
  id: string | null;
  usuario: string;
  rol: string;
}

export const ACTOR_SISTEMA: ActorDocumento = { id: null, usuario: 'SISTEMA', rol: 'SISTEMA' };

/** Estado de la generación asíncrona del PDF (GAF-54). `null` mientras nadie lo ha pedido. */
export type EstadoPdf = 'PENDIENTE' | 'GENERANDO' | 'GENERADO' | 'ERROR';

export interface PdfDocumento {
  estado: EstadoPdf | null;
  /** Clave del objeto en el almacenamiento de archivos. */
  storageKey: string | null;
  generadoAt: Date | null;
  /** Motivo del último fallo; visible hasta que un reintento termine bien. */
  error: string | null;
  intentos: number;
  /** Huella SHA-256 (hex) de los bytes del PDF emitido (GAF-56); `null` hasta que se genere. */
  sha256: string | null;
}

/**
 * Clave determinista: reintentar la generación sobrescribe el mismo objeto, nunca deja copias huérfanas. Cada versión
 * tiene su propia clave (GAF-51): el PDF de una versión anterior nunca se sobrescribe. La versión 1 conserva la clave
 * original.
 */
export function clavePdfDocumento(documentoId: string, codigo: string, version = 1): string {
  const sufijo = version > 1 ? `-v${version}` : '';
  return `documentos/${documentoId}/${codigo}${sufijo}.pdf`;
}

/** PDF emitido que se reemplaza al reabrir el documento (GAF-51). Se conserva como versión histórica, nunca se borra. */
export interface VersionPdfArchivada {
  version: number;
  storageKey: string;
  sha256: string;
  generadoAt: Date | null;
  /** Quién reabrió el documento y por qué. */
  reemplazadoPor: ActorDocumento;
  motivo: string;
  fecha: Date;
}

export interface TransicionDocumento {
  estadoAnterior: EstadoDocumento | null;
  estadoNuevo: EstadoDocumento;
  actor: ActorDocumento;
  motivo: string | null;
  /** Spec §7.7: motivo predefinido del catálogo, en las reaperturas; `motivo` lleva el texto completo. */
  motivoCatalogo?: string | null;
  fecha: Date;
}

export interface DocumentoProps {
  tipo?: TipoDocumento;
  /** `TIPO-CLIENTE-N°-AÑO`; `null` mientras el documento no se aprueba (el número se asigna al aprobar, spec §2). */
  codigo?: string | null;
  estado?: EstadoDocumento;
  proyectoId?: string | null;
  /** Inspección de la que sale el documento (fotos y firma del PDF). Se fija al crearlo y no cambia. */
  inspeccionId?: string | null;
  fecha?: Date;
  creadoPor?: ActorDocumento | null;
  pdf?: Partial<PdfDocumento>;
  /** Versión del PDF vigente (GAF-51): empieza en 1 y sube cada vez que se reabre un documento con PDF emitido. */
  versionPdf?: number;
}

export class Documento {
  private estado: EstadoDocumento;
  private transicionesPendientes: TransicionDocumento[] = [];
  private pdf: PdfDocumento;
  private versionPdf: number;
  private versionesPdfPendientes: VersionPdfArchivada[] = [];
  private numero: number | null;
  private codigoAsignado: string | null;
  readonly tipo: TipoDocumento;
  readonly proyectoId: string | null;
  readonly inspeccionId: string | null;
  readonly fecha: Date | null;
  readonly creadoPor: ActorDocumento | null;

  constructor(
    public readonly id: string,
    public readonly clienteId: string,
    numeroCorrelativo: number | null,
    props: DocumentoProps = {},
  ) {
    this.estado = props.estado ?? 'BORRADOR';
    this.tipo = props.tipo ?? 'INFORME';
    this.numero = numeroCorrelativo;
    this.codigoAsignado = props.codigo ?? null;
    this.proyectoId = props.proyectoId ?? null;
    this.inspeccionId = props.inspeccionId ?? null;
    this.fecha = props.fecha ?? null;
    this.creadoPor = props.creadoPor ?? null;
    this.pdf = { estado: null, storageKey: null, generadoAt: null, error: null, intentos: 0, sha256: null, ...props.pdf };
    this.versionPdf = props.versionPdf ?? 1;
  }

  /**
   * Correlativo por cliente y tipo (el certificado, global). Spec §2: se asigna al aprobar; antes es `null`. Una vez
   * asignado no cambia, ni siquiera si el Administrador reabre el documento y se vuelve a aprobar.
   */
  get numeroCorrelativo(): number | null {
    return this.numero;
  }

  /** Código legible (`INFORME-KAPPA-014-2026`); `null` hasta que el documento tenga número. */
  get codigo(): string | null {
    return this.codigoAsignado;
  }

  tieneNumero(): boolean {
    return this.numero !== null;
  }

  /** Número y código de un documento que por regla ya está numerado (aprobado, enviado o certificado). */
  numeracion(): { numero: number; codigo: string } {
    const codigo = codigoAsignado(this.codigoAsignado, this.id);
    return { numero: this.numero as number, codigo };
  }

  /**
   * Fija el número correlativo y el código. Ocurre una sola vez en la vida del documento (al aprobarlo, o al emitir un
   * certificado): reasignarlo dejaría un hueco o un número repetido en la secuencia del cliente.
   */
  asignarNumero(numero: number, codigo: string): void {
    if (this.numero !== null) {
      throw new Error(`El documento ${this.id} ya tiene el número ${this.codigoAsignado ?? this.numero}: no se puede reasignar`);
    }
    if (!Number.isInteger(numero) || numero <= 0) {
      throw new Error(`El número correlativo debe ser un entero positivo (recibido: ${numero})`);
    }
    this.numero = numero;
    this.codigoAsignado = codigo;
  }

  getVersionPdf(): number {
    return this.versionPdf;
  }

  /**
   * Un trabajo de la cola solo genera si alguien pidió el PDF y aún no está emitido. Un trabajo que llega tarde a un
   * documento reabierto (PDF sin pedir) o ya emitido no hace nada.
   */
  debeGenerarPdf(): boolean {
    return this.pdf.estado !== null && this.pdf.estado !== 'GENERADO';
  }

  /** Verifica, sin cambiar nada, que el documento se pueda reabrir (antes de devolver la inspección al técnico). */
  exigirReapertura(motivo?: string | null): void {
    if (!ESTADOS_REABRIBLES.includes(this.estado)) {
      throw new ReaperturaNoPermitidaError(
        `Solo se puede reabrir para modificar un documento aprobado o enviado (estado actual: ${ETIQUETAS_ESTADO_DOCUMENTO[this.estado]})`,
      );
    }
    if (!motivo?.trim()) {
      throw new MotivoObligatorioError('El motivo es obligatorio para reabrir un documento aprobado');
    }
    if (this.pdf.estado === 'PENDIENTE' || this.pdf.estado === 'GENERANDO') {
      throw new PdfEnCursoError(
        `El PDF del documento ${this.codigo ?? this.id} se está generando: espere a que termine para reabrirlo`,
      );
    }
  }

  /**
   * GAF-51 (decisión C4): el Administrador reabre un documento aprobado (o ya enviado) para modificarlo, con motivo.
   * Vuelve a OBSERVADO como al observarlo; el PDF emitido se archiva como versión histórica (no se borra ni se
   * sobrescribe) y el PDF vigente queda libre para que la nueva aprobación emita otro, con otra huella y otra clave.
   * El número y el código del documento no cambian.
   */
  reabrirParaModificar(actor: ActorDocumento, motivo?: string | null, motivoCatalogo?: string | null): void {
    this.exigirReapertura(motivo);
    const motivoLimpio = (motivo ?? '').trim();
    const fecha = this.fechaSiguiente();
    if (this.pdf.estado === 'GENERADO' && this.pdf.storageKey && this.pdf.sha256) {
      this.versionesPdfPendientes.push({
        version: this.versionPdf,
        storageKey: this.pdf.storageKey,
        sha256: this.pdf.sha256,
        generadoAt: this.pdf.generadoAt,
        reemplazadoPor: actor,
        motivo: motivoLimpio,
        fecha,
      });
      this.versionPdf += 1;
    }
    this.pdf = { estado: null, storageKey: null, generadoAt: null, error: null, intentos: 0, sha256: null };
    this.transicionesPendientes.push({
      estadoAnterior: this.estado,
      estadoNuevo: 'OBSERVADO',
      actor,
      motivo: motivoLimpio,
      ...(motivoCatalogo?.trim() ? { motivoCatalogo: motivoCatalogo.trim() } : {}),
      fecha,
    });
    this.estado = 'OBSERVADO';
  }

  /** Verifica, sin cambiar nada, que el reporte se pueda regenerar con los datos actuales del mapa murino. */
  exigirRegeneracionReporte(): void {
    if (this.tipo !== 'REPORTE') {
      throw new RegeneracionNoPermitidaError('Solo se puede regenerar un Reporte de Inspección de Roedores');
    }
    if (this.estado === 'APROBADO' || this.estado === 'ENVIADO') {
      throw new RegeneracionNoPermitidaError(
        'El reporte ya está aprobado y su contenido es definitivo: para regenerarlo, el Administrador debe reabrirlo primero',
      );
    }
    if (!ESTADOS_REPORTE_REGENERABLE.includes(this.estado)) {
      throw new RegeneracionNoPermitidaError(`Solo se puede regenerar un reporte en revisión u observado (estado actual: ${ETIQUETAS_ESTADO_DOCUMENTO[this.estado]})`);
    }
  }

  /**
   * Spec §4: el reporte se regeneró con los datos actuales del mapa murino (el número no cambia: se asigna al aprobar).
   * Queda en el historial. Un reporte en revisión sigue en revisión; uno observado vuelve a revisión, porque la
   * regeneración es su corrección (sin ella, un reporte observado solo podía anularse).
   */
  registrarRegeneracionReporte(actor: ActorDocumento): void {
    this.exigirRegeneracionReporte();
    this.transicionesPendientes.push({
      estadoAnterior: this.estado,
      estadoNuevo: 'ENVIADO_A_REVISION',
      actor,
      motivo: MOTIVO_REGENERACION_REPORTE,
      fecha: this.fechaSiguiente(),
    });
    this.estado = 'ENVIADO_A_REVISION';
  }

  /** Entrega (y olvida) las versiones de PDF archivadas aún no persistidas: las guarda el repositorio. */
  vaciarVersionesPdfPendientes(): VersionPdfArchivada[] {
    const pendientes = this.versionesPdfPendientes;
    this.versionesPdfPendientes = [];
    return pendientes;
  }

  getPdf(): PdfDocumento {
    return { ...this.pdf };
  }

  /**
   * Pide (o repite tras un error) el PDF. Solo un documento aprobado o enviado tiene un informe definitivo,
   * y una vez emitido es inmutable (GAF-56, spec §13): no se regenera aunque cambien plantilla o catálogos.
   */
  solicitarPdf(): void {
    if (this.estado !== 'APROBADO' && this.estado !== 'ENVIADO') {
      throw new Error(`Solo se puede generar el PDF de un documento aprobado (estado actual: ${ETIQUETAS_ESTADO_DOCUMENTO[this.estado]})`);
    }
    if (this.pdf.estado === 'GENERADO') {
      throw new Error(`El PDF del documento ${this.codigo ?? this.id} ya fue emitido y es inmutable: no se puede volver a generar`);
    }
    this.pdf = { ...this.pdf, estado: 'PENDIENTE', error: null, intentos: 0 };
  }

  iniciarGeneracionPdf(): void {
    this.pdf = { ...this.pdf, estado: 'GENERANDO', error: null, intentos: this.pdf.intentos + 1 };
  }

  marcarPdfGenerado(storageKey: string, fecha: Date, sha256: string): void {
    this.exigirGenerando();
    if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('La huella del PDF debe ser un SHA-256 hexadecimal de 64 caracteres');
    this.pdf = { ...this.pdf, estado: 'GENERADO', storageKey, generadoAt: fecha, error: null, sha256 };
  }

  /** Falla mientras se genera, o antes de empezar (p. ej. no se pudo encolar el trabajo). */
  marcarPdfFallido(motivo: string): void {
    if (this.pdf.estado !== 'PENDIENTE') this.exigirGenerando();
    this.pdf = { ...this.pdf, estado: 'ERROR', error: motivo };
  }

  private exigirGenerando(): void {
    if (this.pdf.estado !== 'GENERANDO') {
      throw new Error(`El PDF del documento ${this.id} no se está generando (estado del PDF: ${this.pdf.estado ?? 'sin pedir'})`);
    }
  }

  /** Deja constancia de la creación (sin estado anterior) en el historial. */
  registrarCreacion(actor: ActorDocumento): void {
    this.transicionesPendientes.push({
      estadoAnterior: null,
      estadoNuevo: this.estado,
      actor,
      motivo: null,
      fecha: this.fechaSiguiente(),
    });
  }

  /**
   * Ahora, pero siempre posterior a la última transición pendiente: el historial se ordena por fecha y varias
   * transiciones en el mismo milisegundo (p. ej. al emitir el informe de una inspección) no deben desordenarse.
   */
  private fechaSiguiente(): Date {
    const ahora = new Date();
    const ultima = this.transicionesPendientes[this.transicionesPendientes.length - 1]?.fecha;
    return ultima && ahora.getTime() <= ultima.getTime() ? new Date(ultima.getTime() + 1) : ahora;
  }

  /**
   * Verifica, sin cambiar nada, que la transición sea posible. Sirve para validar antes de efectos que acompañan a
   * la transición (p. ej. devolver la inspección al técnico al observar).
   */
  exigirTransicion(nuevoEstado: EstadoDocumento, motivo?: string | null): void {
    if (nuevoEstado === 'ANULADO') {
      if (this.tipo === 'INFORME' || this.estado !== 'OBSERVADO') {
        throw new AnulacionNoPermitidaError('Solo se puede anular un reporte o certificado observado');
      }
      if (!motivo?.trim()) throw new MotivoObligatorioError('El motivo es obligatorio para anular el documento');
    }
    if (nuevoEstado === 'ENVIADO_A_REVISION' && this.estado === 'OBSERVADO' && this.tipo !== 'INFORME') {
      throw new AnulacionNoPermitidaError('El reporte o certificado observado debe anularse para crear uno nuevo');
    }
    const permitidas = TRANSICIONES_PERMITIDAS[this.estado];
    // Si el técnico no corrige el informe observado, lo corrige el Supervisor en Web y lo aprueba ahí, tenga ya número
    // (reabierto) o no (observado antes de su primera aprobación).
    const aprobacionTrasCorreccionWeb = nuevoEstado === 'APROBADO' && this.estado === 'OBSERVADO' && this.tipo === 'INFORME';
    if (!permitidas.includes(nuevoEstado) && !aprobacionTrasCorreccionWeb) {
      throw new Error(`No se puede pasar de «${ETIQUETAS_ESTADO_DOCUMENTO[this.estado]}» a «${ETIQUETAS_ESTADO_DOCUMENTO[nuevoEstado]}»`);
    }
    // Observar devuelve el documento (y su inspección) al técnico: sin motivo no sabría qué corregir (GAF-48).
    if (nuevoEstado === 'OBSERVADO' && !motivo?.trim()) {
      throw new MotivoObligatorioError('El motivo es obligatorio para observar el documento');
    }
  }

  transicionarA(nuevoEstado: EstadoDocumento, actor: ActorDocumento = ACTOR_SISTEMA, motivo?: string | null): void {
    this.exigirTransicion(nuevoEstado, motivo);
    // Spec §2/§9: el documento aprobado lleva su número. Quien aprueba lo asigna después de validar la transición
    // (`exigirTransicion`) y antes de aplicarla, en la misma transacción: un rechazo no consume correlativo.
    if (nuevoEstado === 'APROBADO' && this.numero === null) {
      throw new Error(`No se puede aprobar el documento ${this.id} sin número correlativo: asígnelo al aprobar`);
    }
    const motivoLimpio = motivo?.trim() || null;
    this.transicionesPendientes.push({
      estadoAnterior: this.estado,
      estadoNuevo: nuevoEstado,
      actor,
      motivo: motivoLimpio,
      fecha: this.fechaSiguiente(),
    });
    this.estado = nuevoEstado;
  }

  getEstado(): EstadoDocumento {
    return this.estado;
  }

  /** Entrega (y olvida) las transiciones aún no persistidas: las guarda el repositorio. */
  vaciarTransicionesPendientes(): TransicionDocumento[] {
    const pendientes = this.transicionesPendientes;
    this.transicionesPendientes = [];
    return pendientes;
  }
}

/**
 * Código de un documento que por regla ya está numerado: aprobado o enviado (spec §2), certificado (se numera al
 * emitirse) o versión archivada de un PDF (solo se emite al aprobar). Falla si no lo está: sería un dato inconsistente.
 */
export function codigoAsignado(codigo: string | null, documentoId: string): string {
  if (!codigo) throw new Error(`El documento ${documentoId} no tiene número correlativo asignado`);
  return codigo;
}

/**
 * Código legible del documento. Informes y reportes: `TIPO-CLIENTE-NNN-AAAA` (el año solo es una
 * etiqueta: el contador nunca se reinicia). El certificado usa una secuencia global, sin cliente.
 */
export function construirCodigoDocumento(datos: {
  tipo: TipoDocumento;
  codigoCliente: string;
  numero: number;
  anio: number;
}): string {
  const numero = String(datos.numero).padStart(3, '0');
  if (datos.tipo === 'CERTIFICADO') return `CERTIFICADO-${numero}-${datos.anio}`;
  return `${datos.tipo}-${datos.codigoCliente}-${numero}-${datos.anio}`;
}
