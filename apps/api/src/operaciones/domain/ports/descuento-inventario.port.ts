import { ActorCierre } from './informe-inspeccion.port';

/** Insumo aplicado según el snapshot del cierre, tal como se registró en campo. */
export interface ConsumoCerrado {
  insumoId: string;
  lote: string;
  cantidad: number;
  unidad: string | null;
}

/**
 * Inventario (GAF-78): al cerrar una inspección se descuenta lo consumido (lo implementa el módulo de Inventario).
 * Recibe TODOS los consumos del cierre y debe ser idempotente: volver a cerrar una inspección observada solo registra
 * la diferencia con lo ya descontado. Nunca bloquea el cierre por falta de stock.
 */
export interface DescuentoInventarioPort {
  descontarConsumosDeInspeccion(
    inspeccionId: string,
    consumos: ConsumoCerrado[],
    actor: ActorCierre | undefined,
    contexto?: unknown,
  ): Promise<void>;
}

export const DESCUENTO_INVENTARIO = Symbol('DESCUENTO_INVENTARIO');
