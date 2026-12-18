import type { ConfigServicioCorreccion } from '@gafer/contracts';

/** Una operación de campo aceptada por el servidor (de la bitácora de la inspección), tal como la envió la app. */
export interface OperacionEnviada {
  accion: string;
  /** Quien la envió según la sesión (no el actor que declaraba el lote). */
  actorId: string;
  payload: Record<string, unknown>;
}

/** Lo que hace falta para reabrir una inspección devuelta (OBSERVADO) con lo que el técnico ya había enviado. */
export interface DatosCorreccionRepository {
  /**
   * Operaciones del formulario de campo, del acta DRT y de las estaciones (REGISTRO_SERVICIO_CAMPO,
   * REGISTRO_SERVICIO_DRT, REGISTRO_ESTACION y ACTUALIZACION_ESTACION) en orden de recepción, la más antigua primero.
   */
  operacionesEnviadas(inspeccionId: string): Promise<OperacionEnviada[]>;
  /** Sede, tipo, certificado y lo autorizado hoy para el servicio; `null` si el servicio no existe. */
  configServicio(servicioId: string): Promise<ConfigServicioCorreccion | null>;
}

export const DATOS_CORRECCION_REPOSITORY = Symbol('DATOS_CORRECCION_REPOSITORY');
