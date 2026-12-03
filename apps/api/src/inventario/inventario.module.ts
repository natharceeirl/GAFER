import { Module } from '@nestjs/common';
import { InventarioController } from './infrastructure/inventario.controller';
import { RegistrarEntradaStockUseCase } from './application/registrar-entrada-stock.usecase';
import { FijarUmbralStockUseCase } from './application/fijar-umbral-stock.usecase';
import { ConsultarInventarioUseCase } from './application/consultar-inventario.usecase';
import { DescontarConsumoInspeccionUseCase } from './application/descontar-consumo-inspeccion.usecase';
import { INVENTARIO_REPOSITORY } from './domain/ports/inventario.repository';
import { KyselyInventarioRepository } from './infrastructure/kysely-inventario.repository';

@Module({
  controllers: [InventarioController],
  providers: [
    RegistrarEntradaStockUseCase,
    FijarUmbralStockUseCase,
    ConsultarInventarioUseCase,
    DescontarConsumoInspeccionUseCase,
    { provide: INVENTARIO_REPOSITORY, useClass: KyselyInventarioRepository },
  ],
  // Operaciones descuenta el consumo al cerrar cada inspección (GAF-78); Estadísticas puede leer las alertas.
  exports: [DescontarConsumoInspeccionUseCase, ConsultarInventarioUseCase],
})
export class InventarioModule {}
