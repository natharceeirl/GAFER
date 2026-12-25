import { Body, Controller, Inject, Optional, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CrearReporteRoedoresSchema, EstadoDocumentoSchema } from '@gafer/contracts';
import { CrearReporteRoedoresUseCase } from '../application/crear-reporte-roedores.usecase';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { BadRequestErrorDto, NotFoundErrorDto } from '../../shared/infrastructure/dto/error-response.dto';
import { createZodDtoDocumentado } from '../../shared/infrastructure/dto/zod-dto-documentado';

export class CrearReporteRoedoresDto extends createZodDtoDocumentado(CrearReporteRoedoresSchema, {
  proyectoId: 'b1111111-1111-4111-8111-111111111111',
  visitaId: 'e1111111-1111-4111-8111-111111111111',
  incluirAura: true,
}) {}

export class ReporteRoedoresCreadoResponseDto {
  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({
    example: null,
    nullable: true,
    type: String,
    description:
      'REPORTE-CLIENTE-N°-AÑO; numeración propia de los reportes del cliente. El reporte nace en revisión: `null` hasta que ' +
      'se aprueba, que es cuando se le asigna el número (spec §2).',
  })
  codigo!: string | null;

  @ApiProperty({ example: null, nullable: true, type: Number, description: '`null` hasta que el reporte se aprueba' })
  numeroCorrelativo!: number | null;

  @ApiProperty({ enum: EstadoDocumentoSchema.options, example: 'ENVIADO_A_REVISION' })
  estado!: string;

  @ApiProperty({ example: 'e1111111-1111-4111-8111-111111111111', description: 'Visita al cierre de la cual se tomó el mapa' })
  visitaId!: string;

  @ApiProperty({ example: '2026-11-24' })
  fechaVisita!: string;
}

@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos/reportes-roedores')
export class ReportesRoedoresController {
  constructor(
    private readonly crearReporte: CrearReporteRoedoresUseCase,
    @Optional() @Inject(AuditoriaService) private readonly auditoria: AuditoriaService | undefined,
  ) {}

  @Post()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Generar el Reporte de Inspección de Roedores de un proyecto (GAF-63)',
    description:
      'Crea un documento REPORTE con el mapa murino de cada plano del proyecto tal como quedó al cierre de la visita (sin ' +
      '`visitaId`, la última con estaciones registradas): íconos, aura de las últimas 4 inspecciones con su irradiación, ' +
      'resumen e historial de consumo. Los datos se congelan al crearlo: corregir después el mapa no cambia este reporte. ' +
      'Queda en ENVIADO_A_REVISION y sigue el mismo ciclo que el informe: al aprobarlo se genera su PDF (inmutable).',
  })
  @ApiCreatedResponse({ type: ReporteRoedoresCreadoResponseDto })
  @ApiResponse({ status: 400, description: 'Datos inválidos', type: BadRequestErrorDto })
  @ApiResponse({ status: 404, description: 'Proyecto o visita no encontrados', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'La visita (o el proyecto) no tiene estaciones registradas en el mapa murino' })
  async crear(@Body() dto: CrearReporteRoedoresDto, @UsuarioActual() usuario: TokenPayload): Promise<ReporteRoedoresCreadoResponseDto> {
    const { documento, reporte } = await this.crearReporte.ejecutar(
      dto.proyectoId,
      dto.visitaId,
      { id: usuario.id, usuario: usuario.usuario, rol: usuario.cargo },
      { incluirAura: dto.incluirAura },
    );
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'CREAR',
      entidad: 'documento',
      entidadId: documento.id,
      payloadNuevo: {
        codigo: documento.codigo,
        tipo: documento.tipo,
        estado: documento.getEstado(),
        proyectoId: reporte.proyectoId,
        visitaId: reporte.visitaId,
      },
    });
    return {
      id: documento.id,
      codigo: documento.codigo,
      numeroCorrelativo: documento.numeroCorrelativo,
      estado: documento.getEstado(),
      visitaId: reporte.visitaId,
      fechaVisita: reporte.fechaVisita,
    };
  }
}
