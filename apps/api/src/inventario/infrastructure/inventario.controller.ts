import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AlertasInventarioResponse, MovimientosInventarioResponse, StockInsumo, StockInventarioResponse } from '@gafer/contracts';
import { RegistrarEntradaStockUseCase } from '../application/registrar-entrada-stock.usecase';
import { FijarUmbralStockUseCase } from '../application/fijar-umbral-stock.usecase';
import { ConsultarInventarioUseCase } from '../application/consultar-inventario.usecase';
import { ActorInventario } from '../application/comun';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { EntradaStockDto, MovimientosFiltroDto, UmbralStockDto } from './dto/inventario.dto';

function actor(usuario: TokenPayload): ActorInventario {
  return { actorId: usuario.id, actorUsuario: usuario.usuario, actorRol: usuario.cargo };
}

/**
 * Fase 5 — inventario de insumos. Decisión C5: el Administrador registra entradas y umbrales; el Supervisor consulta
 * y recibe las alertas. El consumo se descuenta solo, al cerrar cada inspección (GAF-78).
 */
@ApiTags('Fase 5 - Inventario')
@ApiBearerAuth()
@Controller('inventario')
export class InventarioController {
  constructor(
    private readonly registrarEntrada: RegistrarEntradaStockUseCase,
    private readonly fijarUmbral: FijarUmbralStockUseCase,
    private readonly consultar: ConsultarInventarioUseCase,
  ) {}

  @Get('stock')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Stock disponible por insumo (GAF-80)',
    description: 'Suma de los movimientos de cada insumo, en su unidad de medida. Puede ser negativo (consumos sin entradas registradas).',
  })
  @ApiResponse({ status: 200, description: '{ items }' })
  async stock(): Promise<StockInventarioResponse> {
    return this.consultar.stock();
  }

  @Post('entradas')
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Registrar una entrada de stock (GAF-80)',
    description: 'Compra o ingreso a almacén con lote, cantidad (en la unidad del insumo), fecha y proveedor. Solo el Administrador (C5).',
  })
  @ApiResponse({ status: 201, description: 'Stock actualizado del insumo' })
  @ApiResponse({ status: 400, description: 'Datos inválidos (errors señala el campo)' })
  @ApiResponse({ status: 404, description: 'El insumo no existe' })
  async entrada(@Body() dto: EntradaStockDto, @UsuarioActual() usuario: TokenPayload): Promise<StockInsumo> {
    return this.registrarEntrada.ejecutar({ ...dto, ...actor(usuario) });
  }

  @Put('insumos/:id/umbral')
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Fijar el umbral mínimo de un insumo (GAF-79)',
    description: 'Al llegar al umbral (o bajar de él) el insumo aparece en las alertas; una entrada que lo supera la quita. null quita el umbral.',
  })
  @ApiResponse({ status: 200, description: 'Stock del insumo con su umbral' })
  @ApiResponse({ status: 404, description: 'El insumo no existe' })
  async umbral(
    @Param('id', new ParseUUIDPipe()) insumoId: string,
    @Body() dto: UmbralStockDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<StockInsumo> {
    return this.fijarUmbral.ejecutar({ insumoId, umbralMinimo: dto.umbralMinimo, ...actor(usuario) });
  }

  @Get('movimientos')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({ summary: 'Kardex: movimientos de inventario, del más reciente al más antiguo' })
  @ApiResponse({ status: 200, description: '{ items }' })
  async movimientos(@Query() filtro: MovimientosFiltroDto): Promise<MovimientosInventarioResponse> {
    return this.consultar.movimientos(filtro);
  }

  @Get('alertas')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Alertas de inventario (GAF-79)',
    description:
      'STOCK_BAJO: insumos en o por debajo de su umbral mínimo. CONSUMO_SIN_CONVERSION: consumos de inspecciones cuya unidad no se ' +
      'pudo convertir a la del insumo y quedaron sin descontar, pendientes de ajuste.',
  })
  @ApiResponse({ status: 200, description: '{ total, items }' })
  async alertas(): Promise<AlertasInventarioResponse> {
    return this.consultar.alertas();
  }
}
