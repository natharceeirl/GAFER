import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CorreccionContenidoInformeSchema, type EdicionContenidoInforme } from '@gafer/contracts';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { createZodDtoDocumentado } from '../../shared/infrastructure/dto/zod-dto-documentado';
import { BadRequestErrorDto, NotFoundErrorDto } from '../../shared/infrastructure/dto/error-response.dto';
import { CorregirContenidoInformeUseCase, LeerEdicionContenidoUseCase } from '../application/corregir-contenido-informe.usecase';

export class CorreccionContenidoInformeDto extends createZodDtoDocumentado(CorreccionContenidoInformeSchema, {
  version: 0,
  cambios: { observaciones: ['Se recomienda sellar las perforaciones del almacén'] },
}) {}

@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos/:id/contenido')
export class CorreccionContenidoController {
  constructor(
    private readonly lectura: LeerEdicionContenidoUseCase,
    private readonly correccion: CorregirContenidoInformeUseCase,
  ) {}

  @Get('edicion')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Datos para corregir el contenido del informe',
    description:
      'Valores vigentes de lo que se puede corregir (con las correcciones ya guardadas), la `version` que debe enviarse al ' +
      'guardar, si se puede editar en el estado actual (y por qué no), las opciones del catálogo (insumos y equipos ' +
      'autorizados del servicio, personal activo) y el historial de correcciones con su valor anterior y nuevo.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiResponse({ status: 404, description: 'Documento no encontrado o sin inspección vinculada', type: NotFoundErrorDto })
  edicion(@Param('id', new ParseUUIDPipe()) id: string): Promise<EdicionContenidoInforme> {
    return this.lectura.ejecutar(id);
  }

  @Put()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Corregir el contenido del informe antes de aprobarlo (Spec §4, §8.3)',
    description:
      'El Administrador o el Supervisor complementa o corrige lo registrado en campo mientras el informe está CERRADO, ' +
      'ENVIADO_A_REVISION u OBSERVADO (también tras la reapertura del Administrador). `cambios` lleva solo las secciones ' +
      'corregidas. Lo registrado por el técnico y los catálogos no se modifican: la corrección se guarda aparte y el PDF ' +
      'la imprime. Cada campo cambiado queda en la auditoría (CORREGIR_CONTENIDO: quién, cuándo, valor anterior, nuevo y ' +
      'original, y quién autorizó si el informe aprobado se reabrió). `version` es la leída: si otra persona guardó antes ' +
      'responde 409. El Supervisor debe enviar su contraseña en `claveConfirmacion`. ' +
      'Un informe aprobado o enviado se modifica reabriéndolo (409).',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiOkResponse({ description: 'Datos de edición actualizados (misma forma que GET edicion)' })
  @ApiResponse({ status: 400, description: 'Datos inválidos o insumo, equipo o persona no autorizados', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'Rol sin permiso o contraseña del Supervisor ausente o incorrecta' })
  @ApiResponse({ status: 429, description: 'Supervisor bloqueado 15 minutos tras 5 confirmaciones de contraseña incorrectas' })
  @ApiResponse({ status: 404, description: 'Documento no encontrado o sin inspección vinculada', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'Informe aprobado, enviado o que no admite corrección, o versión desactualizada' })
  corregir(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CorreccionContenidoInformeDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<EdicionContenidoInforme> {
    return this.correccion.ejecutar(id, { id: usuario.id, usuario: usuario.usuario, rol: usuario.cargo }, dto);
  }
}
