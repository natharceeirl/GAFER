import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AgendaResponse, FechaSchema, SedesActivasResponse, UltimaVisitaServicioResponse } from '@gafer/contracts';
import { ListarAgendaUseCase } from '../application/listar-agenda.usecase';
import { ListarSedesAtencionUseCase } from '../application/listar-sedes-atencion.usecase';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';

@ApiTags('Operaciones')
@ApiBearerAuth()
@Controller('operaciones/agenda')
export class AgendaController {
  constructor(
    private readonly listarAgenda: ListarAgendaUseCase,
    private readonly listarSedesAtencion: ListarSedesAtencionUseCase,
  ) {}

  @Get()
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Agenda de visitas del día (GAF-112)',
    description:
      'Para el técnico: sus visitas y las abiertas (sin titular) de la fecha. Para administración y supervisión: todas las del día. ' +
      'Incluye cliente, sede, servicio, insumos y equipos autorizados para trabajar sin conexión.',
  })
  @ApiQuery({ name: 'fecha', required: true, description: 'AAAA-MM-DD' })
  @ApiResponse({ status: 200, description: 'Visitas de la fecha' })
  @ApiResponse({ status: 400, description: 'Fecha ausente o inválida' })
  async listar(@Query('fecha') fecha: string | undefined, @UsuarioActual() user?: TokenPayload): Promise<AgendaResponse> {
    const valida = FechaSchema.safeParse(fecha);
    if (!valida.success) throw new BadRequestException('La fecha es obligatoria y debe tener el formato AAAA-MM-DD');
    return this.listarAgenda.ejecutar(valida.data, user?.cargo === 'TECNICO_OPERADOR' ? user.id : undefined);
  }

  @Get('sedes-activas')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Sedes activas con sus servicios atendibles (GAF-113)',
    description:
      'Para la atención en sede sin visita programada (decisión C12): sedes activas de clientes activos con sus servicios activos ' +
      '(no concluidos ni cancelados), con insumos, equipos autorizados y superficies del contrato. La última visita de cada ' +
      'servicio no se incluye: se pide por servicio en `servicios/{servicioId}/ultima-visita`.',
  })
  @ApiResponse({ status: 200, description: 'Sedes y servicios' })
  async sedesActivas(): Promise<SedesActivasResponse> {
    return this.listarSedesAtencion.ejecutar();
  }

  @Get('servicios/:servicioId/ultima-visita')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Última visita del servicio que se abre (§8.2)',
    description:
      'Datos de la última inspección cerrada del servicio para precargar el formulario: áreas, métodos, equipos, detalle, ' +
      'contacto del cliente, diagnóstico, lotes aplicados y cebo. Solo de ese servicio; null si no hay visitas cerradas.',
  })
  @ApiResponse({ status: 200, description: 'Última visita o null' })
  @ApiResponse({ status: 400, description: 'Identificador de servicio inválido' })
  async ultimaVisita(@Param('servicioId', new ParseUUIDPipe()) servicioId: string): Promise<UltimaVisitaServicioResponse> {
    return this.listarSedesAtencion.ultimaVisita(servicioId);
  }
}
