import { Inject, Injectable } from '@nestjs/common';
import type { EntradaStock, StockInsumo } from '@gafer/contracts';
import { INVENTARIO_REPOSITORY, InventarioRepository } from '../domain/ports/inventario.repository';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { razonSocialVigente } from '../../shared/proveedor-del-catalogo';
import { ActorInventario, ENTIDAD_AUDITORIA, exigirInsumo, MODULO_AUDITORIA, stockDe } from './comun';

/** GAF-80: el Administrador registra una entrada de stock (decisión C5). La cantidad va en la unidad del insumo. */
@Injectable()
export class RegistrarEntradaStockUseCase {
  constructor(
    @Inject(INVENTARIO_REPOSITORY) private readonly repo: InventarioRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async ejecutar(comando: EntradaStock & ActorInventario): Promise<StockInsumo> {
    const insumo = await exigirInsumo(this.repo, comando.insumoId);
    const proveedor = razonSocialVigente(await this.repo.buscarProveedor(comando.proveedor));
    const movimiento = {
      tipo: 'ENTRADA' as const,
      insumoId: insumo.id,
      cantidad: comando.cantidad,
      unidad: insumo.unidadMedida,
      lote: comando.lote,
      proveedor,
      fecha: comando.fecha,
      fechaVencimiento: comando.fechaVencimiento ?? null,
      actor: { id: comando.actorId, usuario: comando.actorUsuario, rol: comando.actorRol },
    };
    await this.repo.agregarMovimientos([movimiento]);

    await this.auditoria.registrarEvento({
      actorId: comando.actorId,
      actorUsuario: comando.actorUsuario,
      actorRol: comando.actorRol,
      modulo: MODULO_AUDITORIA,
      accion: 'ENTRADA_STOCK',
      entidad: ENTIDAD_AUDITORIA,
      entidadId: insumo.id,
      payloadAnterior: null,
      payloadNuevo: {
        lote: movimiento.lote,
        cantidad: movimiento.cantidad,
        unidad: movimiento.unidad,
        fecha: movimiento.fecha,
        fechaVencimiento: movimiento.fechaVencimiento,
        proveedor: movimiento.proveedor,
      },
    });
    return stockDe(this.repo, insumo.id);
  }
}
