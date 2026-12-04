/** Lo mínimo de una inspección para decidir si un técnico puede subir o leer sus evidencias. */
export interface InspeccionDeEvidencia {
  estado: string;
  participantes: string[];
}

/** Lectura de la inspección dueña de una evidencia de campo (fotos y firmas en el almacenamiento). */
export interface InspeccionEvidenciaPort {
  buscar(inspeccionId: string): Promise<InspeccionDeEvidencia | null>;
  /**
   * GAF-39: la evidencia que la sincronización registró con esta clave, y si su archivo ya llegó. `null` si la
   * sincronización todavía no la referencia.
   */
  buscarEvidencia(clave: string): Promise<{ recibida: boolean } | null>;
  /**
   * GAF-39: marca como recibida la evidencia de esta clave (si ya lo estaba, conserva su fecha). Devuelve `false` si la
   * sincronización todavía no la registró.
   */
  marcarRecibida(clave: string): Promise<boolean>;
}

export const INSPECCION_EVIDENCIA_PORT = Symbol('INSPECCION_EVIDENCIA_PORT');
