import type { AlertasInventarioResponse, EntradaStock, MovimientosInventarioResponse, StockInsumo, StockInventarioResponse } from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';

const RUTA = '/inventario';

export async function listarStock(): Promise<StockInsumo[]> {
  return (await apiFetch<StockInventarioResponse>(`${RUTA}/stock`)).items;
}

export async function listarMovimientos() {
  return (await apiFetch<MovimientosInventarioResponse>(`${RUTA}/movimientos`)).items;
}

/** Entradas registradas de un insumo, de la más reciente a la más antigua (hasta 200). */
export async function listarEntradas(insumoId: string) {
  return (await apiFetch<MovimientosInventarioResponse>(`${RUTA}/movimientos`, { consulta: { insumoId, tipo: 'ENTRADA', limit: 200 } })).items;
}

export function listarAlertas(): Promise<AlertasInventarioResponse> {
  return apiFetch<AlertasInventarioResponse>(`${RUTA}/alertas`);
}

export function registrarEntrada(entrada: EntradaStock): Promise<StockInsumo> {
  return apiFetch<StockInsumo>(`${RUTA}/entradas`, { metodo: 'POST', cuerpo: entrada });
}

export function fijarUmbral(insumoId: string, umbralMinimo: number | null): Promise<StockInsumo> {
  return apiFetch<StockInsumo>(`${RUTA}/insumos/${insumoId}/umbral`, { metodo: 'PUT', cuerpo: { umbralMinimo } });
}
