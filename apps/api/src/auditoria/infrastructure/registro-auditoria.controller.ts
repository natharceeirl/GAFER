import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { PaginaEventosAuditoria } from '@gafer/contracts';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { BadRequestErrorDto } from '../../shared/infrastructure/dto/error-response.dto';
import { AuditoriaPaginadaResponseDto } from '../../mantenimiento/infrastructure/dto/mantenimiento-response.dto';
import { ConsultarRegistroAuditoriaUseCase } from '../application/consultar-registro-auditoria.usecase';
import { ExportarRegistroAuditoriaUseCase } from '../application/exportar-registro-auditoria.usecase';
import { ActorAuditoria } from '../application/actor-auditoria';
import { ConsultaRegistroAuditoriaDto, ExportacionRegistroAuditoriaDto } from './dto/registro-auditoria.dto';

function actorDe(usuario: TokenPayload): ActorAuditoria {
  return { id: usuario.id, usuario: usuario.usuario, rol: usuario.cargo };
}

/** Registro de auditoría completo (GAF-75). Decisión C6: solo el Administrador lo consulta y lo exporta. */
@ApiTags('Auditoría')
@ApiBearerAuth()
@Controller('auditoria')
export class RegistroAuditoriaController {
  constructor(
    private readonly consultarRegistro: ConsultarRegistroAuditoriaUseCase,
    private readonly exportarRegistro: ExportarRegistroAuditoriaUseCase,
  ) {}

  @Get()
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Consultar el registro de auditoría (solo Administrador)',
    description:
      'Aprobaciones, observaciones, reaperturas, envíos al cliente, descargas de PDF, altas y cambios de registros, con ' +
      'usuario, rol, fecha y valor anterior/nuevo. Del más reciente al más antiguo. Las fechas `desde`/`hasta` son días ' +
      'completos en hora de Lima. `texto` busca en usuario, acción, entidad, ID y en los valores. Los eventos no se pueden ' +
      'modificar ni borrar (la base lo impide). Supervisor y Técnico reciben 403.',
  })
  @ApiOkResponse({ type: AuditoriaPaginadaResponseDto })
  @ApiResponse({ status: 400, description: 'Filtros inválidos', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'Solo el Administrador consulta el registro' })
  async consultar(
    @Query() query: ConsultaRegistroAuditoriaDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<PaginaEventosAuditoria> {
    return this.consultarRegistro.ejecutar(query, actorDe(usuario));
  }

  @Get('exportar')
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Exportar el registro de auditoría a CSV (solo Administrador)',
    description:
      'Mismos filtros que la consulta, sin paginación. CSV UTF-8 con BOM, separado por punto y coma (Excel con ' +
      'configuración regional en español lo abre en columnas) y fin de línea CRLF. Máximo 50 000 eventos: con más ' +
      'responde 422 pidiendo acotar los filtros. Cada exportación queda auditada (EXPORTAR_AUDITORIA).',
  })
  @ApiOkResponse({ description: 'Archivo CSV', content: { 'text/csv': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 400, description: 'Filtros inválidos', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'Solo el Administrador exporta el registro' })
  @ApiResponse({ status: 422, description: 'Demasiados eventos para exportar: hay que acotar los filtros' })
  async exportar(
    @Query() query: ExportacionRegistroAuditoriaDto,
    @UsuarioActual() usuario: TokenPayload,
    @Res() res: Response,
  ): Promise<void> {
    const { nombreArchivo, contenido } = await this.exportarRegistro.ejecutar(query, actorDe(usuario));
    const cuerpo = Buffer.from(contenido, 'utf-8');
    res
      .status(200)
      .set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
        'Content-Length': String(cuerpo.length),
        'Cache-Control': 'private, no-store',
      })
      .end(cuerpo);
  }
}
