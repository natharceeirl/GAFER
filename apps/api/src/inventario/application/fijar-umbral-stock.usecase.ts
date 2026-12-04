import { Inject, Injectable } from '@nestjs/common';
import type { StockInsumo, UmbralStock } from '@gafer/contracts';
import { INVENTARIO_REPOSITORY, InventarioRepository } from '../domain/ports/inventario.repository';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { ActorInventario, ENTIDAD_AUDITORIA, exigirInsumo, MODULO_AUDITORIA, stockDe } from './comun';

/** GAF-79: el Administrador fija (o quita, con null) el umbral mínimo de un insumo. */
@Injectable()
export class FijarUmbralStockUseCase {
  constructor(
    @Inject(INVENTARIO_REPOSITORY) private readonly repo: InventarioRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async ejecutar(comando: UmbralStock & ActorInventario & { insumoId: string }): Promise<StockInsumo> {
    const insumo = await exigirInsumo(this.repo, comando.insumoId);
    await this.repo.fijarUmbral(insumo.id, comando.umbralMinimo);

    await this.auditoria.registrarEvento({
      actorId: comando.actorId,
      actorUsuario: comando.actorUsuario,
      actorRol: comando.actorRol,
      modulo: MODULO_AUDITORIA,
      accion: 'UMBRAL_STOCK',
      entidad: ENTIDAD_AUDITORIA,
      entidadId: insumo.id,
      payloadAnterior: { umbralMinimo: insumo.umbralMinimo },
      payloadNuevo: { umbralMinimo: comando.umbralMinimo },
    });
    return stockDe(this.repo, insumo.id);
  }
}
