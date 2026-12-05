import * as fs from 'fs';

/**
 * Healthcheck del worker. El worker no tiene servidor HTTP: mientras está sano (escucha la cola y Redis responde)
 * reescribe un archivo cada pocos segundos; Docker comprueba que ese archivo sea reciente con
 * `node dist/salud/latido.js`. Si el proceso se cuelga o pierde Redis, el archivo envejece y el contenedor
 * pasa a "unhealthy".
 */
export const ARCHIVO_LATIDO = process.env.WORKER_LATIDO_ARCHIVO || '/tmp/gafer-worker-latido';
export const INTERVALO_LATIDO_MS = 15_000;
/** Cuatro latidos perdidos seguidos: margen para una pausa larga del bucle de eventos al generar un PDF pesado. */
export const EDAD_MAXIMA_LATIDO_MS = 60_000;

/** Escribe el latido si `comprobar` confirma que el worker está sano. Una comprobación que falla cuenta como no sano. */
export async function latir(comprobar: () => Promise<boolean>, archivo: string = ARCHIVO_LATIDO): Promise<boolean> {
  let sano = false;
  try {
    sano = await comprobar();
  } catch {
    sano = false;
  }
  if (sano) await fs.promises.writeFile(archivo, new Date().toISOString());
  return sano;
}

/** ¿El último latido es más reciente que `edadMaximaMs`? Sin archivo, no. */
export function latidoVigente(archivo: string = ARCHIVO_LATIDO, edadMaximaMs = EDAD_MAXIMA_LATIDO_MS, ahora = Date.now()): boolean {
  try {
    return ahora - fs.statSync(archivo).mtimeMs <= edadMaximaMs;
  } catch {
    return false;
  }
}

/** Late de inmediato y luego cada `intervaloMs`. Devuelve la función para detenerlo. */
export function iniciarLatido(
  comprobar: () => Promise<boolean>,
  { archivo = ARCHIVO_LATIDO, intervaloMs = INTERVALO_LATIDO_MS }: { archivo?: string; intervaloMs?: number } = {},
): () => void {
  const unaVez = () => void latir(comprobar, archivo).catch(() => undefined);
  unaVez();
  const temporizador = setInterval(unaVez, intervaloMs);
  temporizador.unref();
  return () => clearInterval(temporizador);
}

// Uso desde el HEALTHCHECK de Docker: código 0 si el latido es reciente, 1 si no.
if (require.main === module) {
  process.exit(latidoVigente() ? 0 : 1);
}
