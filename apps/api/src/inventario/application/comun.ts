import { NotFoundException } from '@nestjs/common';
import type { StockInsumo } from '@gafer/contracts';
import { InsumoInventario, InventarioRepository } from '../domain/ports/inventario.repository';

export const MODULO_AUDITORIA = 'INVENTARIO';
export const ENTIDAD_AUDITORIA = 'INSUMO';

/** Quien registra el cambio, según la sesión. */
export interface ActorInventario {
  actorId: string | null;
  actorUsuario: string;
  actorRol: string;
}

export async function exigirInsumo(repo: InventarioRepository, insumoId: string): Promise<InsumoInventario> {
  const insumo = await repo.buscarInsumo(insumoId);
  if (!insumo) throw new NotFoundException(`El insumo ${insumoId} no existe en el catálogo`);
  return insumo;
}

export async function stockDe(repo: InventarioRepository, insumoId: string): Promise<StockInsumo> {
  const [stock] = await repo.listarStock(insumoId);
  if (!stock) throw new NotFoundException(`El insumo ${insumoId} no existe en el catálogo`);
  return stock;
}
