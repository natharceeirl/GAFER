/**
 * Stock de insumos (Fase 5). `mantenimiento` define qué insumos existen; aquí se modela cuánto queda de cada uno,
 * como la suma de sus movimientos de kardex (ver `consumo-inspeccion.ts`).
 *
 * Stock negativo: se permite. El cierre de un servicio nunca se bloquea por falta de stock (el técnico ya aplicó el
 * producto en campo); el saldo negativo indica entradas sin registrar y se ve como alerta si el insumo tiene umbral.
 */

/** Alerta de stock bajo (GAF-79): hay umbral y la cantidad disponible lo alcanzó o bajó de él. */
export function estaBajoUmbral(cantidadDisponible: number, umbralMinimo: number | null): boolean {
  return umbralMinimo !== null && cantidadDisponible <= umbralMinimo;
}
