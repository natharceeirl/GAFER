import { Body, Controller, Inject, Optional, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiParam, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';
import { EmitirCertificadoSchema, EstadoDocumentoSchema } from '@gafer/contracts';
import { createZodDtoDocumentado } from '../../shared/infrastructure/dto/zod-dto-documentado';
import { EmitirCertificadoUseCase } from '../application/emitir-certificado.usecase';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { BadRequestErrorDto, NotFoundErrorDto } from '../../shared/infrastructure/dto/error-response.dto';

export class EmitirCertificadoDto extends createZodDtoDocumentado(EmitirCertificadoSchema, {
  fechaEmision: '2026-11-22',
  vigenteHasta: '2027-05-22',
}) {}

export class CertificadoEmitidoResponseDto {
  @ApiProperty({ example: 'e1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'CERTIFICADO-007-2026', description: 'CERTIFICADO-N°-AÑO; una sola secuencia para todos los clientes' })
  codigo!: string;

  @ApiProperty({ example: 7 })
  numeroCorrelativo!: number;

  @ApiProperty({ enum: EstadoDocumentoSchema.options, example: 'APROBADO' })
  estado!: string;

  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111', description: 'Informe sobre el que se emitió' })
  informeId!: string;

  @ApiProperty({ example: '2026-11-20', description: 'Fecha de ejecución de la inspección del informe' })
  fechaServicio!: string;

  @ApiProperty({ example: '2026-11-22', description: 'Fecha de emisión ingresada al emitir' })
  fechaEmision!: string;

  @ApiProperty({ example: '2027-05-22', description: 'Fecha de vencimiento ingresada al emitir (posterior a la emisión)' })
  vigenteHasta!: string;
}

@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos')
export class CertificadosController {
  constructor(
    private readonly emitirCertificado: EmitirCertificadoUseCase,
    @Optional() @Inject(AuditoriaService) private readonly auditoria: AuditoriaService | undefined,
  ) {}

  @Post(':id/certificado')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Emitir el Certificado de Saneamiento Ambiental de un informe',
    description:
      'Crea el documento CERTIFICADO (secuencia global, `CERTIFICADO-NNN-AAAA`) del cliente y la sede del INFORME indicado, ' +
      'vinculado a él, a su inspección y a su servicio. Requisitos: el informe está APROBADO (o ENVIADO), sale de una ' +
      'inspección y su servicio requiere certificado y tiene vigencia en días. Un informe tiene un solo certificado no anulado. ' +
      'Se emite ya APROBADO (su contenido sale del informe, que ya pasó la revisión) y su PDF se encola como al aprobar ' +
      'cualquier documento; una vez emitido es inmutable (SHA-256, versiones si se reabre). Spec §4, §7.3: quien emite ' +
      'ingresa `fechaEmision` y `vigenteHasta` (posterior a la emisión; la emisión no puede ser anterior al servicio). El ' +
      'detalle del informe sugiere hoy y hoy + la vigencia del servicio (`certificado.sugerencia`). Los datos (servicios, productos con registro DIGESA, área tratada) se congelan al emitirlo.',
  })
  @ApiParam({ name: 'id', description: 'UUID del INFORME' })
  @ApiCreatedResponse({ type: CertificadoEmitidoResponseDto })
  @ApiResponse({ status: 400, description: 'Fechas faltantes o incoherentes', type: BadRequestErrorDto })
  @ApiResponse({ status: 404, description: 'Informe no encontrado', type: NotFoundErrorDto })
  @ApiResponse({
    status: 409,
    description: 'El documento no es un informe, no está aprobado, su servicio no requiere certificado (o no tiene vigencia), o ya tiene certificado',
  })
  async emitir(
    @Param('id', new ParseUUIDPipe()) informeId: string,
    @Body() dto: EmitirCertificadoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<CertificadoEmitidoResponseDto> {
    const { documento, datos } = await this.emitirCertificado.ejecutar(
      informeId,
      { id: usuario.id, usuario: usuario.usuario, rol: usuario.cargo },
      { fechaEmision: dto.fechaEmision, vigenteHasta: dto.vigenteHasta },
    );
    // El certificado se numera al emitirse (sale de un informe ya aprobado).
    const { numero, codigo } = documento.numeracion();
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'EMITIR_CERTIFICADO',
      entidad: 'documento',
      entidadId: documento.id,
      payloadNuevo: {
        codigo,
        tipo: documento.tipo,
        estado: documento.getEstado(),
        informeId,
        informeCodigo: datos.informeCodigo,
        fechaServicio: datos.fechaServicio,
        fechaEmision: datos.fechaEmision,
        vigenteHasta: datos.vigenteHasta,
      },
    });
    return {
      id: documento.id,
      codigo,
      numeroCorrelativo: numero,
      estado: documento.getEstado(),
      informeId,
      fechaServicio: datos.fechaServicio,
      fechaEmision: datos.fechaEmision,
      vigenteHasta: datos.vigenteHasta,
    };
  }
}
