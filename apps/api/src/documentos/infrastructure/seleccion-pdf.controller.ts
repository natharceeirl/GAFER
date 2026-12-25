import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SeleccionPdfInformeSchema, type EdicionSeleccionPdfInforme } from '@gafer/contracts';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { createZodDtoDocumentado } from '../../shared/infrastructure/dto/zod-dto-documentado';
import { BadRequestErrorDto, NotFoundErrorDto } from '../../shared/infrastructure/dto/error-response.dto';
import { LeerSeleccionPdfUseCase, SeleccionarPdfInformeUseCase } from '../application/seleccionar-pdf-informe.usecase';

export class SeleccionPdfInformeDto extends createZodDtoDocumentado(SeleccionPdfInformeSchema, {
  version: 0,
  anexos: [{ insumoId: '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f', incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'] }],
  fotosSeleccionadas: ['0b7c1c2e-4a1d-4f6e-9b3a-2d5e6f708192'],
}) {}

@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos/:id/seleccion-pdf')
export class SeleccionPdfController {
  constructor(
    private readonly lectura: LeerSeleccionPdfUseCase,
    private readonly seleccion: SeleccionarPdfInformeUseCase,
  ) {}

  @Get()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Anexos y fotografías que lleva el PDF del informe',
    description:
      'Por insumo consumido, los anexos que tiene en la biblioteca (ficha técnica, MSDS, resolución) y los que se ' +
      'adjuntan; las fotografías de la inspección por orden de captura y las que lleva el PDF, en su orden (sin elegir: ' +
      'las primeras 20); la `version` que debe enviarse al guardar; si se puede cambiar en el estado actual (y por qué no) ' +
      'y el historial de cambios con su valor anterior y nuevo.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiResponse({ status: 404, description: 'Documento no encontrado o sin inspección vinculada', type: NotFoundErrorDto })
  leer(@Param('id', new ParseUUIDPipe()) id: string): Promise<EdicionSeleccionPdfInforme> {
    return this.lectura.ejecutar(id);
  }

  @Put()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Elegir los anexos y las fotografías del PDF antes de aprobar (Spec §4, §6.1, §9)',
    description:
      'El Administrador o el Supervisor elige, mientras el informe está CERRADO, ENVIADO_A_REVISION u OBSERVADO, qué ' +
      'anexos de cada insumo se adjuntan (`anexos`, solo los insumos que cambian) y hasta 20 fotografías en el orden del ' +
      'PDF (`fotosSeleccionadas`; `null` vuelve a las primeras 20 por orden de captura). El PDF que se genera al aprobar ' +
      'aplica la selección. Cada cambio queda en la auditoría (SELECCIONAR_CONTENIDO_PDF: quién, cuándo, valor anterior, ' +
      'nuevo y original, y quién autorizó si el informe aprobado se reabrió). `version` es la leída: si otra persona ' +
      'guardó antes responde 409. Un informe aprobado o enviado se modifica reabriéndolo (409).',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiOkResponse({ description: 'Selección actualizada (misma forma que GET)' })
  @ApiResponse({ status: 400, description: 'Datos inválidos, o insumo, anexo o fotografía que no es del informe', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'Solo el Administrador o el Supervisor' })
  @ApiResponse({ status: 404, description: 'Documento no encontrado o sin inspección vinculada', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'Informe aprobado, enviado o que no admite selección, o versión desactualizada' })
  seleccionar(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SeleccionPdfInformeDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<EdicionSeleccionPdfInforme> {
    return this.seleccion.ejecutar(id, { id: usuario.id, usuario: usuario.usuario, rol: usuario.cargo }, dto);
  }
}
