import type { AlertasInventarioResponse } from '@gafer/contracts';

/** Alertas de inventario (stock bajo y consumos sin conversión); las calcula el módulo de Inventario. */
export interface InventarioAlertasPort {
  alertas(): Promise<AlertasInventarioResponse>;
}

export const INVENTARIO_ALERTAS = Symbol('INVENTARIO_ALERTAS');
