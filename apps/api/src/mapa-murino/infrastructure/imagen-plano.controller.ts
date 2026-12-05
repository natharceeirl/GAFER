import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, Put, UseFilters } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { ImagenDelPlano, SubidaImagenPlano } from '@gafer/contracts';
import type { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { BadRequestErrorDto, NotFoundErrorDto } from '../../shared/infrastructure/dto/error-response.dto';
import { ConfirmarImagenPlanoUseCase } from '../application/confirmar-imagen-plano.usecase';
import { SolicitarSubidaImagenPlanoUseCase } from '../application/solicitar-subida-imagen-plano.usecase';
import { UbicarEstacionEnImagenUseCase } from '../application/ubicar-estacion-en-imagen.usecase';
import { ConfirmarImagenPlanoDto, SolicitarSubidaImagenPlanoDto, UbicarEstacionEnImagenDto } from './dto/imagen-plano.dto';
import { MapaErroresFilter } from './mapa-errores.filter';

/**
 * Imagen de fondo del plano (GAF-101): un plano dibujado en Office o una captura satelital, con las estaciones
 * ubicadas encima. La gestionan Administración, Supervisión y el Técnico titular de una visita activa del proyecto o con un servicio activo en la sede;
 * todos la ven en el listado de planos y en cada visita.
 */
@ApiTags('Fase 3 - Mapa Murino')
@ApiBearerAuth()
@UseFilters(MapaErroresFilter)
@Controller('mapa-murino/planos/:planoId')
export class ImagenPlanoController {
  constructor(
    private readonly solicitarSubida: SolicitarSubidaImagenPlanoUseCase,
    private readonly confirmarImagen: ConfirmarImagenPlanoUseCase,
    private readonly ubicarEstacion: UbicarEstacionEnImagenUseCase,
  ) {}

  @Post('imagen/subida')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Pedir la URL para subir la imagen de fondo del plano',
    description:
      'Solo PNG o JPEG de hasta 10 MB. El servidor elige una clave nueva en cada subida (planos/<plano>/<uuid>.png|jpg), así que ' +
      'reemplazar la imagen nunca sobrescribe la anterior. El cliente sube el archivo con un PUT a `uploadUrl` y después la confirma.',
  })
  @ApiParam({ name: 'planoId', description: 'UUID del plano' })
  @ApiResponse({ status: 400, description: 'Formato o tamaño no admitidos', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'El Técnico no es titular de una visita activa ni tiene un servicio activo en la sede' })
  @ApiResponse({ status: 404, description: 'Plano no encontrado', type: NotFoundErrorDto })
  async subida(
    @Param('planoId', new ParseUUIDPipe()) planoId: string,
    @Body() dto: SolicitarSubidaImagenPlanoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<SubidaImagenPlano> {
    return this.solicitarSubida.ejecutar(planoId, dto, { id: usuario.id, cargo: usuario.cargo });
  }

  @Put('imagen')
  @HttpCode(200)
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Confirmar la imagen subida como imagen vigente del plano',
    description:
      'El servidor lee el archivo del almacenamiento y exige un PNG o JPEG real de hasta 10 MB. Queda como una versión nueva, vigente desde hoy: ' +
      'las visitas anteriores se siguen viendo con la imagen de su día y las estaciones se vuelven a ubicar sobre la nueva. ' +
      'Confirmar la misma clave otra vez es idempotente y devuelve la versión ya registrada.',
  })
  @ApiParam({ name: 'planoId', description: 'UUID del plano' })
  @ApiOkResponse({ description: 'Imagen vigente del plano' })
  @ApiResponse({ status: 400, description: 'Clave ajena, archivo no subido, formato o tamaño no admitidos', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'El Técnico no es titular de una visita activa ni tiene un servicio activo en la sede' })
  @ApiResponse({ status: 404, description: 'Plano no encontrado', type: NotFoundErrorDto })
  async confirmar(
    @Param('planoId', new ParseUUIDPipe()) planoId: string,
    @Body() dto: ConfirmarImagenPlanoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ImagenDelPlano> {
    return this.confirmarImagen.ejecutar(planoId, dto.key, usuario.id, { id: usuario.id, cargo: usuario.cargo });
  }

  @Put('estaciones/:estacionId/ubicacion')
  @HttpCode(200)
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Ubicar o mover una estación sobre la imagen vigente del plano',
    description:
      'La posición es relativa a la imagen (x e y de 0 a 1), así que se ve igual en cualquier tamaño de pantalla. ' +
      'No cambia lo registrado en las visitas ni la posición que envía la app sobre la cuadrícula.',
  })
  @ApiParam({ name: 'planoId', description: 'UUID del plano' })
  @ApiParam({ name: 'estacionId', description: 'UUID de la estación' })
  @ApiOkResponse({ description: 'Imagen vigente con sus estaciones ubicadas' })
  @ApiResponse({ status: 400, description: 'Posición fuera de la imagen', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'El Técnico no es titular de una visita activa ni tiene un servicio activo en la sede' })
  @ApiResponse({ status: 404, description: 'Plano o estación no encontrados', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'El plano no tiene imagen' })
  async ubicar(
    @Param('planoId', new ParseUUIDPipe()) planoId: string,
    @Param('estacionId', new ParseUUIDPipe()) estacionId: string,
    @Body() dto: UbicarEstacionEnImagenDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ImagenDelPlano> {
    return this.ubicarEstacion.ejecutar(planoId, estacionId, dto.posicion, { id: usuario.id, cargo: usuario.cargo });
  }
}
