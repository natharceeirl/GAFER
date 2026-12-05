import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/**
 * Opciones de CORS a partir de `CORS_ORIGINS` (lista separada por comas).
 * - Sin valor: CORS abierto, como en desarrollo (mismo efecto que `app.enableCors()` sin argumentos).
 * - `*`: cualquier origen, de forma explícita.
 * - Lista: solo esos orígenes (esquema + host + puerto, sin ruta). Un valor mal escrito detiene el arranque.
 */
export function opcionesCors(valor: string | undefined): CorsOptions {
  const entradas = (valor ?? '')
    .split(',')
    .map((origen) => origen.trim())
    .filter((origen) => origen.length > 0);
  if (entradas.length === 0) return {};
  if (entradas.length === 1 && entradas[0] === '*') return { origin: '*' };
  return { origin: entradas.map(origenValido) };
}

function origenValido(valor: string): string {
  let url: URL | null = null;
  try {
    url = new URL(valor);
  } catch {
    url = null;
  }
  const soloOrigen = url !== null && (url.pathname === '/' || url.pathname === '') && !url.search && !url.hash;
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || !soloOrigen) {
    throw new Error(`CORS_ORIGINS debe ser "*" o una lista de orígenes http(s) separados por comas; valor inválido: "${valor}"`);
  }
  return url.origin;
}

export interface ServidorOpenApi {
  url: string;
  descripcion: string;
}

/**
 * Servidor que anuncia la especificación OpenAPI. Por defecto `/` (el mismo origen que sirve /docs), así la
 * documentación funciona igual en local y detrás de un proxy. `OPENAPI_SERVER_URL` permite fijarlo si hiciera falta.
 */
export function servidoresOpenApi(valor: string | undefined): ServidorOpenApi[] {
  const url = valor?.trim();
  if (!url) return [{ url: '/', descripcion: 'Mismo origen que la documentación' }];
  return [{ url: url.replace(/\/+$/, ''), descripcion: 'Servidor configurado (OPENAPI_SERVER_URL)' }];
}
