import { Inject, Injectable } from '@nestjs/common';
import type {
  AlertaInventario,
  AlertasInventarioResponse,
  MovimientosFiltro,
  MovimientosInventarioResponse,
  StockInventarioResponse,
} from '@gafer/contracts';
import { INVENTARIO_REPOSITORY, InventarioRepository } from '../domain/ports/inventario.repository';
import { faltanteDeStock } from '../domain/stock-insumo';

/** Consulta de stock, kardex y alertas (Administrador y Supervisor). */
@Injectable()
export class ConsultarInventarioUseCase {
  constructor(@Inject(INVENTARIO_REPOSITORY) private readonly repo: InventarioRepository) {}

  async stock(): Promise<StockInventarioResponse> {
    return { items: await this.repo.listarStock() };
  }

  async movimientos(filtro: MovimientosFiltro): Promise<MovimientosInventarioResponse> {
    return { items: await this.repo.listarMovimientos(filtro) };
  }

  /**
   * GAF-79: insumos en o por debajo de su umbral mínimo (se calcula en cada consulta, así una entrada que supera el
   * umbral la quita sola) y consumos de inspecciones que no se pudieron descontar por la unidad (GAF-78). Un saldo
   * negativo es STOCK_INSUFICIENTE (tenga o no umbral) en lugar de stock bajo.
   */
  async alertas(): Promise<AlertasInventarioResponse> {
    const deStock: AlertaInventario[] = [];
    for (const s of await this.repo.listarStock()) {
      const base = { insumoId: s.insumoId, nombreComercial: s.nombreComercial, unidadMedida: s.unidadMedida, cantidadDisponible: s.cantidadDisponible };
      const faltante = faltanteDeStock(s.cantidadDisponible);
      if (faltante > 0) deStock.push({ tipo: 'STOCK_INSUFICIENTE', ...base, faltante });
      else if (s.bajoUmbral && s.umbralMinimo !== null) deStock.push({ tipo: 'STOCK_BAJO', ...base, umbralMinimo: s.umbralMinimo });
    }
    const items = [...deStock, ...(await this.repo.listarPendientes())];
    return { total: items.length, items };
  }
}
