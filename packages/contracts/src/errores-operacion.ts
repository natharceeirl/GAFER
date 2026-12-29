/**
 * Códigos estables con que la API rechaza la atención o la sincronización de un servicio (D1). Viajan en el campo
 * `codigo` del cuerpo del error junto al `message` de siempre, así los teléfonos anteriores siguen leyendo el mensaje
 * y la app traduce cada caso a una acción clara sin depender del texto.
 */
export const CODIGOS_RECHAZO_OPERACION = {
  /** 400: la visita ya no existe o no pertenece al servicio (p. ej. datos de una prueba anterior). */
  VISITA_INEXISTENTE: 'VISITA_INEXISTENTE',
  /** 403: la visita tiene otro técnico titular. */
  VISITA_DE_OTRO_TECNICO: 'VISITA_DE_OTRO_TECNICO',
  /** 403: el servicio no está activo y no admite atenciones en sede. */
  SERVICIO_INACTIVO: 'SERVICIO_INACTIVO',
  /** 403: el técnico no participa en la inspección. */
  NO_PARTICIPA: 'NO_PARTICIPA',
  /** 409: la inspección ya está cerrada. */
  INSPECCION_CERRADA: 'INSPECCION_CERRADA',
  /** 409: el servicio tiene abierta la inspección de otra visita. */
  INSPECCION_DE_OTRA_VISITA: 'INSPECCION_DE_OTRA_VISITA',
  /** 400: el técnico de la sesión (o el actor de una operación) no existe en Personal. */
  TECNICO_NO_REGISTRADO: 'TECNICO_NO_REGISTRADO',
  /** 404: la inspección ya no existe. */
  INSPECCION_INEXISTENTE: 'INSPECCION_INEXISTENTE',
} as const;
export type CodigoRechazoOperacion = (typeof CODIGOS_RECHAZO_OPERACION)[keyof typeof CODIGOS_RECHAZO_OPERACION];
