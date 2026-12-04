/**
 * Logger mínimo de la app de campo. En producción no escribe en consola (evita ruido y filtrar datos
 * en logcat); solo en desarrollo (__DEV__). En ambos casos conserva los últimos eventos en memoria
 * para poder consultarlos como diagnóstico.
 */
export type NivelLog = 'warn' | 'error';

export interface EventoLog {
  nivel: NivelLog;
  /** Instante ISO del evento. */
  en: string;
  mensaje: string;
  /** Argumentos adicionales (errores, objetos) tal como se recibieron. */
  detalle: unknown[];
}

export const MAX_EVENTOS_LOG = 50;

const eventos: EventoLog[] = [];

function enDesarrollo(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

function registrar(nivel: NivelLog, mensaje: string, detalle: unknown[]): void {
  eventos.push({ nivel, en: new Date().toISOString(), mensaje, detalle });
  if (eventos.length > MAX_EVENTOS_LOG) eventos.splice(0, eventos.length - MAX_EVENTOS_LOG);
  if (enDesarrollo()) {
    if (nivel === 'warn') console.warn(mensaje, ...detalle);
    else console.error(mensaje, ...detalle);
  }
}

export const log = {
  warn: (mensaje: string, ...detalle: unknown[]): void => registrar('warn', mensaje, detalle),
  error: (mensaje: string, ...detalle: unknown[]): void => registrar('error', mensaje, detalle),
};

/** Copia de los últimos eventos registrados (más antiguo primero). */
export function obtenerEventosLog(): EventoLog[] {
  return eventos.slice();
}

export function limpiarEventosLog(): void {
  eventos.length = 0;
}
