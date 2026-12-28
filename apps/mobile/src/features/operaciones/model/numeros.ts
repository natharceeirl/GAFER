/**
 * Número escrito por el técnico, con punto o coma decimal: undefined si el texto está vacío o no es un número
 * (no se inventa un 0).
 */
export function numeroOVacio(texto: string | null | undefined): number | undefined {
  const limpio = (texto ?? '').trim().replace(',', '.');
  if (limpio === '') return undefined;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : undefined;
}

/** El mismo texto con punto decimal si es un número; cualquier otro texto queda como está. */
export function textoConPuntoDecimal(texto: string): string {
  return numeroOVacio(texto) === undefined ? texto : texto.trim().replace(',', '.');
}
