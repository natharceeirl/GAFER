import { Body, Controller, HttpCode, Inject, Optional, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiParam, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CrearReporteRoedoresSchema, EstadoDocumentoSchema, type ReporteRoedores } from '@gafer/contracts';
import { CrearReporteRoedoresUseCase } from '../application/crear-reporte-roedores.usecase';
import { RegenerarReporteRoedoresUseCase } from '../application/regenerar-reporte-roedores.usecase';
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
  @ApiResponse({
    status: 409,
    description:
      'La visita (o el proyecto) no tiene estaciones registradas en el mapa murino, o ya tiene un reporte sin anular ' +
      '(`codigo: REPORTE_YA_EXISTE`, con su `documentoId`)',
  })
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

export class ReporteRoedoresRegeneradoResponseDto {
  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ enum: EstadoDocumentoSchema.options, example: 'ENVIADO_A_REVISION', description: 'Un reporte observado vuelve a revisión' })
  estado!: string;

  @ApiProperty({ example: null, nullable: true, type: String, description: 'No cambia: el número se asigna al aprobar (spec §2)' })
  codigo!: string | null;

  @ApiProperty({ example: 2, description: 'Versión de los datos congelados que queda vigente (1 es la de la creación)' })
  version!: number;

  @ApiProperty({ example: 'e1111111-1111-4111-8111-111111111111' })
  visitaId!: string;

  @ApiProperty({ example: '2026-11-24' })
  fechaVisita!: string;
}

/** Spec §4: corregir el reporte de roedores antes de aprobarlo, regenerándolo con el mapa murino actual. */
@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos')
export class RegenerarReporteRoedoresController {
  constructor(
    private readonly regenerarReporte: RegenerarReporteRoedoresUseCase,
    @Optional() @Inject(AuditoriaService) private readonly auditoria: AuditoriaService | undefined,
  ) {}

  @Post(':id/regenerar-reporte')
  @HttpCode(200)
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Regenerar el Reporte de Inspección de Roedores con los datos actuales del mapa murino (spec §4)',
    description:
      'Vuelve a congelar el mapa murino de la misma visita (mismo cálculo y presentación que al crearlo) en el MISMO ' +
      'documento: no lo anula, no crea otro y no cambia su número (se asigna al aprobar). Sirve tras corregir las estaciones ' +
      'de la visita en el mapa murino; las secciones de texto salen del informe de la visita y se corrigen allí. Los datos ' +
      'anteriores se conservan como versión (son inmutables). Solo para un REPORTE en revisión u observado; uno observado ' +
      'vuelve a revisión. Queda en el historial y en la auditoría (REGENERAR_REPORTE), y las vistas previas pedidas antes ' +
      'dejan de valer. 409 si el documento no es un reporte de roedores o ya está aprobado (hay que reabrirlo primero).',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiOkResponse({ type: ReporteRoedoresRegeneradoResponseDto })
  @ApiResponse({ status: 403, description: 'Solo el Administrador o el Supervisor' })
  @ApiResponse({ status: 404, description: 'Documento, proyecto o visita no encontrados', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'No es un reporte de roedores, ya está aprobado o la visita no tiene estaciones registradas' })
  async regenerar(@Param('id', new ParseUUIDPipe()) id: string, @UsuarioActual() usuario: TokenPayload): Promise<ReporteRoedoresRegeneradoResponseDto> {
    const { documento, reporte, anterior, version } = await this.regenerarReporte.ejecutar(id, {
      id: usuario.id,
      usuario: usuario.usuario,
      rol: usuario.cargo,
    });
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'REGENERAR_REPORTE',
      entidad: 'documento',
      entidadId: documento.id,
      payloadAnterior: { version: version - 1, ...resumenAuditoria(anterior) },
      payloadNuevo: { version, estado: documento.getEstado(), ...resumenAuditoria(reporte) },
    });
    return {
      id: documento.id,
      estado: documento.getEstado(),
      codigo: documento.codigo,
      version,
      visitaId: reporte.visitaId,
      fechaVisita: reporte.fechaVisita,
    };
  }
}

/** Lo justo para reconocer qué se congeló, sin copiar todo el mapa en la auditoría. */
function resumenAuditoria(reporte: ReporteRoedores) {
  return {
    proyectoId: reporte.proyectoId,
    visitaId: reporte.visitaId,
    planos: reporte.planos.length,
    estaciones: reporte.planos.reduce((total, p) => total + p.estaciones.length, 0),
  };
}
