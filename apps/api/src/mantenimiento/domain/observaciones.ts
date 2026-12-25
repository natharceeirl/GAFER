/** Observaciones libres (spec §7.3, §7.5): se recortan; vacías o en blanco quedan como "sin observaciones" (null). */
export function normalizarObservaciones(valor: string | null | undefined): string | null {
  const texto = valor?.trim();
  return texto ? texto : null;
}
