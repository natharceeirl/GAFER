import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AlertasResponse,
  CarpetaClienteResponse,
  ClientesSinServicioResponse,
  ConsumoInsumosResponse,
  ControlActividadesResponse,
  EstadisticasDrtResponse,
  HistorialServiciosResponse,
  ResumenClientesResponse,
  ServiciosPorTipoResponse,
} from '@gafer/contracts';
import { ObtenerResumenClienteUseCase } from '../application/obtener-resumen-cliente.usecase';
import { ObtenerResumenClientesUseCase } from '../application/obtener-resumen-clientes.usecase';
import { ObtenerControlActividadesUseCase } from '../application/obtener-control-actividades.usecase';
import { ObtenerAlertasUseCase } from '../application/obtener-alertas.usecase';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import type { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { ObtenerEstadisticasDrtUseCase } from '../application/obtener-estadisticas-drt.usecase';
import { ObtenerConsumoInsumosUseCase, ObtenerServiciosPorTipoUseCase } from '../application/estadisticas-operacion.usecases';
import { ObtenerClientesSinServicioUseCase } from '../application/obtener-clientes-sin-servicio.usecase';
import { ObtenerCarpetaClienteUseCase, ObtenerHistorialServiciosUseCase } from '../application/expediente-cliente.usecases';
import { RecomendacionesClienteUseCase } from '../application/recomendaciones-cliente.usecase';
import type { RecomendacionCliente } from '../domain/ports/recomendaciones-cliente.repository';
import {
  ClientesSinServicioQueryDto,
  ControlActividadesQueryDto,
  CumplimientoRecomendacionDto,
  EstadisticasDrtQueryDto,
  FiltroEstadisticasOperacionDto,
  HistorialServiciosQueryDto,
  ResumenClientesQueryDto,
} from './dto/panel-estadisticas.dto';

@ApiTags('Fase 4 - Estadísticas')
@ApiBearerAuth()
@Controller('estadisticas')
export class EstadisticasController {
  constructor(
    private readonly obtenerResumenCliente: ObtenerResumenClienteUseCase,
    private readonly obtenerResumenClientes: ObtenerResumenClientesUseCase,
    private readonly obtenerControlActividades: ObtenerControlActividadesUseCase,
    private readonly obtenerAlertas: ObtenerAlertasUseCase,
    private readonly obtenerEstadisticasDrt: ObtenerEstadisticasDrtUseCase,
    private readonly obtenerServiciosPorTipo: ObtenerServiciosPorTipoUseCase,
    private readonly obtenerConsumoInsumos: ObtenerConsumoInsumosUseCase,
    private readonly obtenerClientesSinServicio: ObtenerClientesSinServicioUseCase,
    private readonly obtenerHistorialServicios: ObtenerHistorialServiciosUseCase,
    private readonly obtenerCarpetaCliente: ObtenerCarpetaClienteUseCase,
    private readonly recomendacionesCliente: RecomendacionesClienteUseCase,
  ) {}

  @Get('alertas')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Alertas activas del panel de control (GAF-74)',
    description:
      'Se calculan en cada consulta: certificados por vencer según la anticipación del cliente (o la del sistema, 30 días ' +
      'por defecto), documentos en revisión hace más de 48 horas, clientes sin servicio hace 90 días o más (o desde su alta) ' +
      'y estaciones en aura roja en la última visita de su plano. Cada alerta trae categoría, severidad, la entidad con ' +
      'sus ids para enlazarla, un mensaje y una fecha de referencia.',
  })
  @ApiResponse({ status: 200, description: '{ hoy, anticipacionCertificadoPorDefecto, alertas }' })
  async alertas(): Promise<AlertasResponse> {
    return this.obtenerAlertas.ejecutar();
  }

  @Get('clientes/resumen')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Resumen de clientes del panel de control (GAF-71)',
    description:
      'Por cliente activo: último servicio (última inspección cerrada), próxima visita sin ejecutar, próximo vencimiento ' +
      'de certificado (última inspección cerrada del servicio + vigencia), cumplimiento del período (visitas ejecutadas / ' +
      'visitas programadas hasta hoy) y consumos recientes (los 3 insumos más usados del período). Con tipoServicio, solo ' +
      'los clientes con un servicio de ese tipo y las métricas de esos servicios. Período máximo de 366 días.',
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
      'que participó (cerradas y abiertas). Sin técnico en el filtro agrega una fila para las visitas sin titular. Filtros ' +
      'opcionales de cliente, sede (proyecto) y tipo de servicio, que acotan las visitas y las inspecciones.',
  })
  @ApiResponse({ status: 200, description: '{ desde, hasta, tecnicos }' })
  @ApiResponse({ status: 400, description: 'Período, técnico, cliente, sede o tipo de servicio inválidos (errors señala el campo)' })
  async actividades(@Query() filtro: ControlActividadesQueryDto): Promise<ControlActividadesResponse> {
    return this.obtenerControlActividades.ejecutar(filtro);
  }

  @Get('drt')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Estadísticas DRT con los gráficos de las planillas de GAFER (GAF-106)',
    description:
      'Del último acta DRT sincronizado de cada inspección ejecutada (CERRADO, ENVIADO_A_REVISION o APROBADO) del ' +
      'período: situación actual (última inspección de cada sede), últimas 5 inspecciones, resumen mensual, consumo ' +
      'mensual de cebo en gramos y desglose por área (plano del Mapa Murino). Filtros opcionales de cliente, sede y ' +
      'área. Período máximo de 366 días. Las definiciones de cada métrica están en @gafer/contracts (estadisticas-drt.ts).',
  })
  @ApiResponse({ status: 200, description: '{ desde, hasta, situacionActual, ultimasInspecciones, resumenMensual, consumoMensualCebo, porArea, areasDisponibles }' })
  @ApiResponse({ status: 400, description: 'Período, cliente, sede o área inválidos (errors señala el campo)' })
  async drt(@Query() filtro: EstadisticasDrtQueryDto): Promise<EstadisticasDrtResponse> {
    return this.obtenerEstadisticasDrt.ejecutar(filtro);
  }

  @Get('servicios-por-tipo')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Servicios ejecutados por tipo de servicio, por mes y en total',
    description:
      'Cuenta las inspecciones ejecutadas (CERRADO, ENVIADO_A_REVISION o APROBADO) con fecha de ejecución en el período ' +
      'según el tipo de su servicio contratado: totales del período y un elemento por mes con los 7 tipos. Filtros ' +
      'opcionales de cliente, sede, técnico participante y tipo de servicio. Período máximo de 366 días. Las definiciones están en ' +
      '@gafer/contracts (estadisticas-operacion.ts).',
  })
  @ApiResponse({ status: 200, description: '{ desde, hasta, total, totales, porMes }' })
  @ApiResponse({ status: 400, description: 'Período, cliente, sede o técnico inválidos (errors señala el campo)' })
  async serviciosPorTipo(@Query() filtro: FiltroEstadisticasOperacionDto): Promise<ServiciosPorTipoResponse> {
    return this.obtenerServiciosPorTipo.ejecutar(filtro);
  }

  @Get('consumo-insumos')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Consumo mensual de insumos en la unidad de cada insumo',
    description:
      'Suma por mes los insumos congelados al cerrar cada inspección ejecutada del período (cantidad registrada en campo, ' +
      'convertida a la unidad del insumo: ml ↔ L y g ↔ kg), fechados por la ejecución del servicio. Los insumos van del ' +
      'más usado (en más inspecciones) al menos usado; lo que no se puede convertir se cuenta en consumosSinConvertir. ' +
      'Filtros opcionales de cliente, sede, técnico participante y tipo de servicio. Período máximo de 366 días. Las definiciones están en ' +
      '@gafer/contracts (estadisticas-operacion.ts).',
  })
  @ApiResponse({ status: 200, description: '{ desde, hasta, insumos, consumosSinConvertir }' })
  @ApiResponse({ status: 400, description: 'Período, cliente, sede o técnico inválidos (errors señala el campo)' })
  async consumoInsumos(@Query() filtro: FiltroEstadisticasOperacionDto): Promise<ConsumoInsumosResponse> {
    return this.obtenerConsumoInsumos.ejecutar(filtro);
  }

  @Get('clientes/sin-servicio')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Clientes sin servicio en 90 días o más, por tipo de servicio',
    description:
      'Clientes activos con 90 días o más desde su último servicio (o desde su alta si nunca lo recibieron), de más a ' +
      'menos días. Con tipoServicio, solo los clientes con un servicio activo de ese tipo y el último servicio de ese ' +
      'tipo (o la contratación del servicio si nunca se ejecutó).',
  })
  @ApiResponse({ status: 200, description: '{ hoy, diasUmbral, tipoServicio, clientes }' })
  @ApiResponse({ status: 400, description: 'Tipo de servicio inválido (errors señala el campo)' })
  async clientesSinServicio(@Query() consulta: ClientesSinServicioQueryDto): Promise<ClientesSinServicioResponse> {
    return this.obtenerClientesSinServicio.ejecutar(consulta);
  }

  @Get('clientes/:id/historial')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Historial acumulativo de servicios del cliente (expediente digital)',
    description:
      'Todas las inspecciones ejecutadas del cliente (CERRADO, ENVIADO_A_REVISION o APROBADO), sin límite de fechas, ' +
      'paginadas con limit y offset. orden=fecha: más reciente primero; orden=servicio: por tipo de servicio y luego ' +
      'fecha. Filtros opcionales de sede (proyecto) y tipo de servicio.',
  })
  @ApiParam({ name: 'id', description: 'UUID del cliente' })
  @ApiResponse({ status: 200, description: '{ total, limit, offset, orden, items }' })
  @ApiResponse({ status: 400, description: 'Cliente, orden, página o filtros inválidos' })
  @ApiResponse({ status: 404, description: 'El cliente no existe' })
  async historial(@Param('id', new ParseUUIDPipe()) id: string, @Query() consulta: HistorialServiciosQueryDto): Promise<HistorialServiciosResponse> {
    return this.obtenerHistorialServicios.ejecutar(id, consulta);
  }

  @Get('clientes/:id/carpeta')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Carpeta de PDF del cliente: CLIENTE / PROYECTO / SERVICIO / AÑO',
    description:
      'Documentos del cliente con PDF definitivo (APROBADO o ENVIADO), del más reciente al más antiguo, con la ruta de ' +
      'su carpeta. El servicio sale de la inspección del informe, del servicio certificado o de la visita del reporte.',
  })
  @ApiParam({ name: 'id', description: 'UUID del cliente' })
  @ApiResponse({ status: 200, description: '{ clienteId, codigoCorto, documentos }' })
  @ApiResponse({ status: 404, description: 'El cliente no existe' })
  async carpeta(@Param('id', new ParseUUIDPipe()) id: string): Promise<CarpetaClienteResponse> {
    return this.obtenerCarpetaCliente.ejecutar(id);
  }

  @Get('clientes/:clienteId/recomendaciones')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({ summary: 'Listar recomendaciones registradas para el cliente y su cumplimiento' })
  @ApiParam({ name: 'clienteId', description: 'UUID del cliente' })
  @ApiResponse({ status: 200, description: '{ items } con el número de inspecciones y la última fecha por recomendación' })
  @ApiResponse({ status: 404, description: 'El cliente no existe' })
  async recomendaciones(@Param('clienteId', new ParseUUIDPipe()) clienteId: string): Promise<{ items: RecomendacionCliente[] }> {
    return this.recomendacionesCliente.listar(clienteId);
  }

  @Patch('clientes/:clienteId/recomendaciones/cumplimiento')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({ summary: 'Actualizar el cumplimiento de una recomendación del cliente' })
  @ApiParam({ name: 'clienteId', description: 'UUID del cliente' })
  @ApiResponse({ status: 200, description: 'Recomendación con su cumplimiento actualizado' })
  @ApiResponse({ status: 404, description: 'El cliente o la recomendación no existe' })
  async actualizarCumplimientoRecomendacion(
    @Param('clienteId', new ParseUUIDPipe()) clienteId: string,
    @Body() dto: CumplimientoRecomendacionDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<RecomendacionCliente> {
    return this.recomendacionesCliente.actualizarCumplimiento(clienteId, dto, usuario);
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
