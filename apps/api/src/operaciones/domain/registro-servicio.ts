/**
 * Registros del servicio que llegan desde la app: el formulario de campo (Identificación, conformidad del cliente...) y
 * el acta DRT. Son la fuente del informe; la inspección solo guarda aparte las horas de inicio y término (§4).
 */
export const TIPOS_REGISTRO_SERVICIO: ReadonlySet<string> = new Set(['REGISTRO_SERVICIO_CAMPO', 'REGISTRO_SERVICIO_DRT']);

/**
 * Lo único que se admite en una inspección ya cerrada cuyo informe no se aprobó, si se cerró sin su registro del
 * servicio (el cierre llegó antes que el formulario): el registro que falta y las fotos o firmas que viajan en el
 * mismo lote.
 */
export const TIPOS_DATOS_TARDIOS: ReadonlySet<string> = new Set([...TIPOS_REGISTRO_SERVICIO, 'REGISTRO_ARCHIVO']);

export interface HorarioServicio {
  horaInicio: string | null;
  horaFin: string | null;
}

const HORA = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/;

function hora(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const limpio = valor.trim();
  return HORA.test(limpio) ? limpio.slice(0, 5) : null;
}

/**
 * Horas de inicio y término declaradas en un registro del servicio (el formulario usa `horaFin`; el acta DRT,
 * `horaTermino`). `null` si la operación no es un registro del servicio o no trae ninguna hora válida.
 */
export function horarioDesdeRegistro(tipo: string, payload: Record<string, unknown> | null | undefined): HorarioServicio | null {
  if (!TIPOS_REGISTRO_SERVICIO.has(tipo) || !payload) return null;
  const horaInicio = hora(payload.horaInicio);
  const horaFin = hora(tipo === 'REGISTRO_SERVICIO_DRT' ? payload.horaTermino : payload.horaFin);
  return horaInicio || horaFin ? { horaInicio, horaFin } : null;
}
