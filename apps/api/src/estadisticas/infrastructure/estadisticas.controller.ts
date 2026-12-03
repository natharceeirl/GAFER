import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ControlActividadesResponse, ResumenClientesResponse } from '@gafer/contracts';
import { ObtenerResumenClienteUseCase } from '../application/obtener-resumen-cliente.usecase';
import { ObtenerResumenClientesUseCase } from '../application/obtener-resumen-clientes.usecase';
import { ObtenerControlActividadesUseCase } from '../application/obtener-control-actividades.usecase';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { ControlActividadesQueryDto, ResumenClientesQueryDto } from './dto/panel-estadisticas.dto';

@ApiTags('Fase 4 - Estadísticas')
@ApiBearerAuth()
@Controller('estadisticas')
export class EstadisticasController {
  constructor(
    private readonly obtenerResumenCliente: ObtenerResumenClienteUseCase,
    private readonly obtenerResumenClientes: ObtenerResumenClientesUseCase,
    private readonly obtenerControlActividades: ObtenerControlActividadesUseCase,
  ) {}

  @Get('clientes/resumen')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Resumen de clientes del panel de control (GAF-71)',
    description:
      'Por cliente activo: último servicio (última inspección cerrada), próxima visita sin ejecutar, próximo vencimiento ' +
      'de certificado (última inspección cerrada del servicio + vigencia) y cumplimiento del período (visitas ejecutadas / ' +
      'visitas programadas hasta hoy). Período máximo de 366 días.',
  })
  @ApiResponse({ status: 200, description: '{ desde, hasta, clientes }' })
  @ApiResponse({ status: 400, description: 'Período inválido (errors señala el campo)' })
  async resumenClientes(@Query() periodo: ResumenClientesQueryDto): Promise<ResumenClientesResponse> {
    return this.obtenerResumenClientes.ejecutar(periodo);
  }

  @Get('actividades')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Control de actividades por técnico (GAF-71)',
    description:
      'Por técnico: visitas como titular programadas hasta hoy y ejecutadas, cumplimiento, e inspecciones del período en ' +
      'que participó (cerradas y abiertas). Sin técnico en el filtro agrega una fila para las visitas sin titular.',
  })
  @ApiResponse({ status: 200, description: '{ desde, hasta, tecnicos }' })
  @ApiResponse({ status: 400, description: 'Período o técnico inválido (errors señala el campo)' })
  async actividades(@Query() filtro: ControlActividadesQueryDto): Promise<ControlActividadesResponse> {
    return this.obtenerControlActividades.ejecutar(filtro);
  }

  @Get('clientes/:id/resumen')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Obtener resumen operativo de cliente (Scaffold Fase 4)',
    description: 'Calcula métricas consolidadas de servicios ejecutados para el expediente del cliente.',
  })
  @ApiParam({ name: 'id', description: 'UUID del cliente' })
  async resumen(@Param('id') id: string) {
    return this.obtenerResumenCliente.ejecutar(id);
  }
}
