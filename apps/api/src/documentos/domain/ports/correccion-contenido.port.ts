import type { CorreccionRegistrada } from '@gafer/contracts';
import type {
  BaseContenidoInforme,
  CatalogoCorreccion,
  CorreccionesContenido,
  DiferenciaContenido,
} from '../correccion-contenido';
import type { ActorDocumento, EstadoDocumento } from '../documento';
import type { ContextoTransaccional, TipoDocumento } from './numerador-correlativo.port';

export interface DocumentoCorregible {
  id: string;
  tipo: TipoDocumento;
  estado: EstadoDocumento;
  inspeccionId: string | null;
}

/** Correcciones guardadas del documento y su versión (0 si nunca se corrigió). */
export interface CorreccionesGuardadas {
  correcciones: CorreccionesContenido;
  version: number;
}

/** Administrador que reabrió el informe aprobado: autoriza las correcciones posteriores (Spec §8.3, §8.4). */
export interface AutorizacionCorreccion {
  usuario: string;
  rol: string;
  /** ISO 8601 */
  fecha: string;
  motivo: string | null;
}

export interface RegistroCorrecciones {
  actor: ActorDocumento;
  diferencias: DiferenciaContenido[];
  /** Versión que deja el guardado. */
  version: number;
  estadoDocumento: EstadoDocumento;
  autorizadoPor: AutorizacionCorreccion | null;
}

/** Correcciones del contenido de un informe: se guardan aparte de lo registrado en campo, que no se modifica. */
export interface CorreccionContenidoRepository {
  /** Con contexto transaccional bloquea la fila del documento hasta cerrar la transacción. */
  documento(id: string, contexto?: ContextoTransaccional): Promise<DocumentoCorregible | null>;
  correcciones(documentoId: string, contexto?: ContextoTransaccional): Promise<CorreccionesGuardadas>;
  guardar(documentoId: string, guardadas: CorreccionesGuardadas, actor: ActorDocumento, contexto?: ContextoTransaccional): Promise<void>;
  /** Insumos y equipos autorizados del servicio de la inspección y el personal activo, del catálogo vigente. */
  catalogo(inspeccionId: string): Promise<CatalogoCorreccion>;
  /** Reapertura del Administrador si es la que dejó el documento en corrección (sin aprobación posterior). */
  reaperturaVigente(documentoId: string, contexto?: ContextoTransaccional): Promise<AutorizacionCorreccion | null>;
  /** Un evento inmutable de auditoría por campo cambiado, en la misma transacción que el guardado. */
  registrar(documentoId: string, registro: RegistroCorrecciones, contexto?: ContextoTransaccional): Promise<void>;
  /** Correcciones registradas en la auditoría, de la más reciente a la más antigua. */
  historial(documentoId: string): Promise<CorreccionRegistrada[]>;
}

/** Lo registrado en campo de una inspección, sin correcciones. */
export interface BaseContenidoInformePort {
  baseContenido(inspeccionId: string): Promise<BaseContenidoInforme>;
}

export const CORRECCION_CONTENIDO_REPOSITORY = Symbol('CORRECCION_CONTENIDO_REPOSITORY');
export const BASE_CONTENIDO_INFORME = Symbol('BASE_CONTENIDO_INFORME');
