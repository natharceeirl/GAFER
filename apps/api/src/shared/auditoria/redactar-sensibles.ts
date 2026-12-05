/** Marca que reemplaza el valor de un campo sensible en la auditoría y en los logs. */
export const VALOR_REDACTADO = '[REDACTADO]';

const FRAGMENTOS_SENSIBLES = ['clave', 'password', 'contrasena', 'token', 'secret'];

function esClaveSensible(clave: string): boolean {
  const normalizada = clave
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return FRAGMENTOS_SENSIBLES.some((f) => normalizada.includes(f));
}

/**
 * Copia del valor con los campos sensibles (clave, password, contraseña, token, refreshToken, accessToken, secret y
 * cualquier clave que los contenga) reemplazados por "[REDACTADO]", a cualquier profundidad. No modifica el original.
 */
export function redactarCamposSensibles<T>(valor: T): T {
  return redactar(valor, new WeakSet<object>()) as T;
}

function redactar(valor: unknown, vistos: WeakSet<object>): unknown {
  if (valor === null || typeof valor !== 'object') return valor;
  if (vistos.has(valor)) return '[CIRCULAR]';
  vistos.add(valor);
  if (Array.isArray(valor)) return valor.map((v) => redactar(v, vistos));
  if (valor instanceof Date) return valor;
  const resultado: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
    resultado[k] = esClaveSensible(k) ? VALOR_REDACTADO : redactar(v, vistos);
  }
  return resultado;
}
