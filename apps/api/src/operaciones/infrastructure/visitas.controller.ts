import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { TecnicosProgramablesResponse, VisitaProgramacion, VisitasPagina } from '@gafer/contracts';
import { ProgramarVisitaUseCase } from '../application/programar-visita.usecase';
import { ActualizarVisitaUseCase } from '../application/actualizar-visita.usecase';
import { CancelarVisitaUseCase } from '../application/cancelar-visita.usecase';
import { ConsultarProgramacionUseCase } from '../application/consultar-programacion.usecase';
import { ActorVisita } from '../application/programacion-visitas.comun';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { VisitaActualizacionDto, VisitaRegistroDto, VisitasFiltroDto } from './dto/visitas.dto';

function actor(usuario: TokenPayload): ActorVisita {
  return { actorId: usuario.id, actorUsuario: usuario.usuario, actorRol: usuario.cargo };
}

/**
 * GAF-72: programación de visitas para Administración y Supervisión. Lo programado lo ve el técnico en su agenda
 * (GET /operaciones/agenda): sus visitas como titular y las que no tienen titular (decisión C12).
 */
@ApiTags('Operaciones')
@ApiBearerAuth()
@Controller('operaciones/visitas')
export class VisitasController {
  constructor(
    private readonly programar: ProgramarVisitaUseCase,
    private readonly actualizar: ActualizarVisitaUseCase,
    private readonly cancelar: CancelarVisitaUseCase,
    private readonly consultar: ConsultarProgramacionUseCase,
  ) {}

  @Post()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Programar una visita (GAF-72)',
    description:
      'Para un servicio contratado activo, no concluido ni cancelado, con sede y cliente activos. La fecha es de hoy en adelante ' +
      '(Lima). El técnico titular es opcional y debe ser un técnico operador activo. El cliente y la sede salen del servicio.',
  })
  @ApiResponse({ status: 201, description: 'Visita programada' })
  @ApiResponse({ status: 400, description: 'Fecha, hora o titular inválidos (errors señala el campo)' })
  @ApiResponse({ status: 404, description: 'El servicio no existe' })
  @ApiResponse({ status: 409, description: 'El servicio no admite visitas (concluido, cancelado o dado de baja)' })
  async crear(@Body() dto: VisitaRegistroDto, @UsuarioActual() usuario: TokenPayload): Promise<VisitaProgramacion> {
    return this.programar.ejecutar({ ...dto, ...actor(usuario) });
  }

  @Get()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Listar visitas programadas (GAF-72)',
    description: 'Filtra por rango de fechas, servicio, sede, cliente, técnico titular o sin titular. Ordena por fecha y hora.',
  })
  @ApiResponse({ status: 200, description: '{ items, total }' })
  async listar(@Query() filtro: VisitasFiltroDto): Promise<VisitasPagina> {
    return this.consultar.listarVisitas(filtro);
  }

  @Get('tecnicos')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({ summary: 'Técnicos que pueden ser titulares (GAF-72)', description: 'Técnicos operadores activos.' })
  @ApiResponse({ status: 200, description: '{ tecnicos: [{ id, nombreCompleto }] }' })
  async tecnicos(): Promise<TecnicosProgramablesResponse> {
    return this.consultar.listarTecnicos();
  }

  @Patch(':id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Reprogramar una visita o cambiar su titular (GAF-72)',
    description: 'Solo mientras la visita no tenga inspección ni registro de campo. tecnicoTitularId: null quita el titular.',
  })
  @ApiResponse({ status: 200, description: 'Visita actualizada' })
  @ApiResponse({ status: 400, description: 'Cambio vacío, fecha pasada o titular inválido' })
  @ApiResponse({ status: 404, description: 'La visita no existe' })
  @ApiResponse({ status: 409, description: 'La visita ya tiene una inspección iniciada' })
  async actualizarVisita(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: VisitaActualizacionDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<VisitaProgramacion> {
    return this.actualizar.ejecutar({ id, cambios: dto, ...actor(usuario) });
  }

  @Delete(':id')
  @HttpCode(204)
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Cancelar una visita (GAF-72)',
    description: 'La elimina si no tiene inspección ni registro de campo; lo que tenía queda en la auditoría.',
  })
  @ApiResponse({ status: 204, description: 'Visita cancelada' })
  @ApiResponse({ status: 404, description: 'La visita no existe' })
  @ApiResponse({ status: 409, description: 'La visita ya tiene una inspección iniciada' })
  async cancelarVisita(@Param('id', new ParseUUIDPipe()) id: string, @UsuarioActual() usuario: TokenPayload): Promise<void> {
    await this.cancelar.ejecutar({ id, ...actor(usuario) });
  }
}
