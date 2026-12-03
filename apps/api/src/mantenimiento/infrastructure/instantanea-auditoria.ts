/** Campos que nunca se copian a la auditoría, estén donde estén. */
const SENSIBLE = /clave|hash|password|token|secret/i;

function sinSensibles(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(sinSensibles);
  if (valor !== null && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([clave]) => !SENSIBLE.test(clave))
        .map(([clave, v]) => [clave, sinSensibles(v)]),
    );
  }
  return valor;
}

/**
 * Copia plana de una entidad para el valor anterior/nuevo de la auditoría (GAF-75). Se toma antes de ejecutar el caso
 * de uso: como el repositorio puede devolver el mismo objeto que luego se modifica, se copia, no se referencia.
 */
export function instantaneaAuditable(entidad: object | null | undefined): Record<string, unknown> | null {
  if (!entidad) return null;
  return sinSensibles(JSON.parse(JSON.stringify(entidad))) as Record<string, unknown>;
}
