/**
 * ¿Ya está el archivo en el almacenamiento? (GAF-39) Las fotos y firmas se suben aparte de los datos (decisión C15):
 * el servidor da por llegada una evidencia cuando su archivo existe en el almacenamiento, no cuando el teléfono lo dice.
 */
export interface ArchivoAlmacenadoPort {
  /** Un error del almacenamiento (no "no existe") se propaga: quien llama decide cómo tratarlo. */
  existe(clave: string): Promise<boolean>;
}

export const ARCHIVO_ALMACENADO = Symbol('ARCHIVO_ALMACENADO');
