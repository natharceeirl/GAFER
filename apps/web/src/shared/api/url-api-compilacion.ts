/** Datos de la compilación que deciden si `VITE_API_URL` es válida. */
export interface EntornoCompilacion {
  /** Valor de `VITE_API_URL`; `undefined` si nadie la definió. */
  url: string | undefined;
  /** La compilación corre en Vercel, donde la web y la API están en dominios distintos. */
  enVercel: boolean;
}

const AYUDA = 'Defina VITE_API_URL con el origen de la API, sin /api (por ejemplo, https://gafer.example.com), y vuelva a compilar.';

function esLocal(host: string): boolean {
  return host === 'localhost' || host === '[::1]' || host.startsWith('127.');
}

/**
 * Motivo por el que una compilación de producción no debe continuar, o `null`. La dirección queda fija en los archivos
 * generados: con una equivocada la web se publica igual y nadie puede ingresar.
 *
 * El valor vacío es a propósito fuera de Vercel: así compilan las imágenes de `infra/prod`, donde la web y la API
 * comparten dominio y la web llama a `/api` en su mismo origen.
 */
export function problemaUrlApi({ url, enVercel }: EntornoCompilacion): string | null {
  if (url === undefined) {
    return `Falta VITE_API_URL: la web quedaría apuntando a http://localhost:3000 y nadie podría ingresar. ${AYUDA}`;
  }
  const valor = url.trim();
  if (valor === '') {
    return enVercel ? `VITE_API_URL está vacía: en Vercel la API está en otro dominio. ${AYUDA}` : null;
  }
  let destino: URL;
  try {
    destino = new URL(valor);
  } catch {
    return `VITE_API_URL no es una dirección válida ("${valor}"). ${AYUDA}`;
  }
  if (valor !== url || !/^https?:$/.test(destino.protocol) || destino.search || destino.hash) {
    return `VITE_API_URL no es una dirección válida ("${url}"). ${AYUDA}`;
  }
  if (/\/api\/*$/.test(destino.pathname)) return `VITE_API_URL no debe terminar en /api ("${valor}"): la web agrega esa parte. ${AYUDA}`;
  if (enVercel && (destino.protocol !== 'https:' || esLocal(destino.hostname))) {
    return `VITE_API_URL debe ser una dirección pública con https:// ("${valor}"): el navegador bloquea las demás. ${AYUDA}`;
  }
  return null;
}
