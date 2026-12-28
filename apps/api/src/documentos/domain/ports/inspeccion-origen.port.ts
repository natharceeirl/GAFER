import { ContextoTransaccional } from './numerador-correlativo.port';

/** Lo que el documento necesita saber de la inspección de campo de la que sale. */
export interface InspeccionOrigen {
  id: string;
  codigo: string;
  /** Cliente y proyecto del servicio contratado de la inspección. */
  clienteId: string;
  proyectoId: string;
  /** Estado de la inspección: solo una inspección cerrada (no BORRADOR) puede tener documento. */
  estado: string;
}

export interface InspeccionOrigenPort {
  /** Con contexto transaccional bloquea la fila de la inspección hasta cerrar la transacción. */
  buscar(inspeccionId: string, contexto?: ContextoTransaccional): Promise<InspeccionOrigen | null>;
  /**
   * GAF-48: observar el informe devuelve la inspección al técnico (CERRADO → OBSERVADO) para que la corrija y la
   * vuelva a cerrar. Conserva participantes, evidencias y snapshot. Si la inspección no está CERRADO lanza 409.
   */
  devolverParaCorreccion(inspeccionId: string, contexto?: ContextoTransaccional): Promise<void>;
  /**
   * Cierra una inspección observada al reaprobar su informe desde Web, conservando los datos de campo, y deja el
   * cierre en la bitácora de la inspección (accion CIERRE, actor = quien reaprobó).
   */
  cerrarTrasCorreccionWeb(inspeccionId: string, cierre: CierreWeb, contexto: ContextoTransaccional): Promise<void>;
}

/** Quién cerró la inspección al reaprobar y desde qué documento. */
export interface CierreWeb {
  actorId: string | null;
  documentoId: string;
}

export const DETALLE_CIERRE_WEB = 'Cerrada al reaprobar el informe desde la web';

export const INSPECCION_ORIGEN = Symbol('INSPECCION_ORIGEN');

export function mensajeInspeccionNoDevolvible(inspeccionId: string): string {
  return `La inspección ${inspeccionId} no está cerrada: no se puede devolver al técnico`;
}

export function mensajeInspeccionNoCerrable(inspeccionId: string): string {
  return `La inspección ${inspeccionId} no está observada: no se puede cerrar al reaprobar el informe`;
}
