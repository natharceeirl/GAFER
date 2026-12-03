import { Inject, Injectable } from '@nestjs/common';
import type {
  AlertaInventario,
  AlertasInventarioResponse,
  MovimientosFiltro,
  MovimientosInventarioResponse,
  StockInventarioResponse,
} from '@gafer/contracts';
import { INVENTARIO_REPOSITORY, InventarioRepository } from '../domain/ports/inventario.repository';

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
   * umbral la quita sola) y consumos de inspecciones que no se pudieron descontar por la unidad (GAF-78).
   */
  async alertas(): Promise<AlertasInventarioResponse> {
    const stockBajo: AlertaInventario[] = (await this.repo.listarStock())
      .filter((s) => s.bajoUmbral && s.umbralMinimo !== null)
      .map((s) => ({
        tipo: 'STOCK_BAJO',
        insumoId: s.insumoId,
        nombreComercial: s.nombreComercial,
        unidadMedida: s.unidadMedida,
        cantidadDisponible: s.cantidadDisponible,
        umbralMinimo: s.umbralMinimo as number,
      }));
    const items = [...stockBajo, ...(await this.repo.listarPendientes())];
    return { total: items.length, items };
  }
}
