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
}

export const INSPECCION_ORIGEN = Symbol('INSPECCION_ORIGEN');
