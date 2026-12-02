/** Lo mínimo de una inspección para decidir si un técnico puede subir o leer sus evidencias. */
export interface InspeccionDeEvidencia {
  estado: string;
  participantes: string[];
}

/** Lectura de la inspección dueña de una evidencia de campo (fotos y firmas en el almacenamiento). */
export interface InspeccionEvidenciaPort {
  buscar(inspeccionId: string): Promise<InspeccionDeEvidencia | null>;
}

export const INSPECCION_EVIDENCIA_PORT = Symbol('INSPECCION_EVIDENCIA_PORT');
