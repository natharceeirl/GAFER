import { Inject, Injectable } from '@nestjs/common';
import { INVENTARIO_REPOSITORY, InventarioRepository } from '../domain/ports/inventario.repository';
import { planificarDescuento } from '../domain/consumo-inspeccion';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import type { ConsumoCerrado, DescuentoInventarioPort } from '../../operaciones/domain/ports/descuento-inventario.port';
import type { ActorCierre } from '../../operaciones/domain/ports/informe-inspeccion.port';

/**
 * GAF-78: descuenta del stock lo consumido en una inspección al cerrarla, dentro de la transacción del cierre.
 * Compara lo que el snapshot dice que se consumió con lo que la inspección ya descontó y registra solo la diferencia:
 * volver a cerrar una inspección observada nunca descuenta dos veces. Los consumos cuya unidad no se puede convertir
 * a la del insumo no descuentan; quedan como pendientes de ajuste (alerta CONSUMO_SIN_CONVERSION).
 * El stock puede quedar negativo: no se bloquea el cierre del técnico.
 */
@Injectable()
export class DescontarConsumoInspeccionUseCase implements DescuentoInventarioPort {
  constructor(@Inject(INVENTARIO_REPOSITORY) private readonly repo: InventarioRepository) {}

  async descontarConsumosDeInspeccion(
    inspeccionId: string,
    consumos: ConsumoCerrado[],
    actor: ActorCierre | undefined,
    contexto?: unknown,
  ): Promise<void> {
    const yaDescontado = await this.repo.consumoNetoDeInspeccion(inspeccionId, contexto);
    const insumoIds = [...new Set([...consumos.map((c) => c.insumoId), ...[...yaDescontado.keys()].map((clave) => clave.split('|')[0])])];
    const unidades = insumoIds.length > 0 ? await this.repo.unidadesDeInsumos(insumoIds, contexto) : new Map();

    const plan = planificarDescuento(consumos, unidades, yaDescontado);

    if (plan.movimientos.length > 0) {
      // Con el servidor en UTC, la fecha por defecto de la base ya es la del día siguiente desde las 19:00 de Lima.
      const fecha = fechaHoyLima();
      await this.repo.agregarMovimientos(
        plan.movimientos.map((m) => ({ ...m, fecha, inspeccionId, actor })),
        contexto,
      );
    }
    await this.repo.reemplazarPendientes(inspeccionId, plan.pendientes, contexto);
  }
}
