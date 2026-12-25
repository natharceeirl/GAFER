/**
 * Stock de insumos (Fase 5). `mantenimiento` define qué insumos existen; aquí se modela cuánto queda de cada uno,
 * como la suma de sus movimientos de kardex (ver `consumo-inspeccion.ts`).
 *
 * Stock negativo: se permite, porque el cierre de un servicio nunca se bloquea por falta de stock (el técnico ya aplicó
 * el producto en campo, a menudo sin conexión, y rechazarlo perdería el consumo real). Pero no se muestra como un saldo
 * normal ni se recorta a cero (eso ocultaría el dato): el kardex conserva el movimiento y el saldo negativo se informa
 * como stock insuficiente, con lo que falta registrar, en el inventario y como alerta ALTA aunque no haya umbral.
 */

/** Cantidad que falta registrar como entrada para que el saldo no sea negativo (3 decimales); 0 si no falta nada. */
export function faltanteDeStock(cantidadDisponible: number): number {
  return cantidadDisponible < 0 ? Number((-cantidadDisponible).toFixed(3)) : 0;
}

/** Alerta de stock bajo (GAF-79): hay umbral y la cantidad disponible lo alcanzó o bajó de él. */
export function estaBajoUmbral(cantidadDisponible: number, umbralMinimo: number | null): boolean {
  return umbralMinimo !== null && cantidadDisponible <= umbralMinimo;
}
