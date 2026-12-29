/** Marca que reemplaza el valor de un campo sensible en la auditoría y en los logs. */
export const VALOR_REDACTADO = '[REDACTADO]';

const FRAGMENTOS_SENSIBLES = [
  'clave',
  'password',
  'contrasena',
  'token',
  'secret',
  'authorization',
  'cookie',
  'firma',
  'foto',
  'imagen',
  'dni',
  'telefono',
  'correo',
  'email',
];

const PATRON_DATA_URL_IMAGEN = /^data:image\/[a-z0-9.+-]+;base64,/i;
const PATRON_BASE64_LARGO = /^[A-Za-z0-9+/=\r\n]{257,}$/;
const MAX_CLAVES_RESUMEN = 20;

function esClaveSensible(clave: string): boolean {
  const normalizada = clave
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return FRAGMENTOS_SENSIBLES.some((f) => normalizada.includes(f));
}

function esCadenaBinariaSensible(valor: string): boolean {
  const limpio = valor.trim();
  if (PATRON_DATA_URL_IMAGEN.test(limpio)) return true;
  return limpio.length > 256 && PATRON_BASE64_LARGO.test(limpio);
}

/**
 * Copia del valor con los campos sensibles (clave, password, contraseña, token, secret, authorization, cookie,
 * firma, foto, imagen, dni, telefono, correo, email y variantes) y cadenas base64/data-URL de imagen reemplazados
 * por "[REDACTADO]", a cualquier profundidad. No modifica el original.
 */
export function redactarCamposSensibles<T>(valor: T): T {
  return redactar(valor, new WeakSet<object>()) as T;
}

/**
 * Resumen compacto de un payload HTTP para logs de auditoría: conserva solo el tipo y hasta 20 claves de primer
 * nivel (sin valores, binarios ni PII). Evita volcar cuerpos de hasta 5 MB en RAM o stdout.
 */
export function resumirPayloadAuditoria(valor: unknown): unknown {
  if (valor === null || valor === undefined) return null;
  if (Array.isArray(valor)) {
    return { tipo: 'array', cantidad: valor.length };
  }
  if (typeof valor !== 'object') {
    return { tipo: typeof valor };
  }
  const claves = Object.keys(valor as Record<string, unknown>);
  return {
    tipo: 'object',
    totalClaves: claves.length,
    claves: claves.slice(0, MAX_CLAVES_RESUMEN),
  };
}

function redactar(valor: unknown, vistos: WeakSet<object>): unknown {
  if (valor === null) return null;
  if (typeof valor === 'string') {
    return esCadenaBinariaSensible(valor) ? VALOR_REDACTADO : valor;
  }
  if (typeof valor !== 'object') return valor;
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
