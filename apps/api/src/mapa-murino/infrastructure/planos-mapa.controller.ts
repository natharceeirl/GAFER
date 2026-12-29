import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Post, Put, Res, UseFilters } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { EstadoMapaSync, ImagenDelPlano, MapaVisita, Plano, SedeInicialMapa, VisitaDelPlano } from '@gafer/contracts';
import type { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { BadRequestErrorDto, NotFoundErrorDto } from '../../shared/infrastructure/dto/error-response.dto';
import { CrearPlanoUseCase } from '../application/crear-plano.usecase';
import { ListarPlanosUseCase } from '../application/listar-planos.usecase';
import { LeerImagenPlanoUseCase } from '../application/leer-imagen-plano.usecase';
import { ListarVisitasPlanoUseCase } from '../application/listar-visitas-plano.usecase';
import { ObtenerEstadoMapaSyncUseCase } from '../application/obtener-estado-mapa-sync.usecase';
import { ObtenerMapaVisitaUseCase } from '../application/obtener-mapa-visita.usecase';
import { ObtenerSedeInicialUseCase } from '../application/obtener-sede-inicial.usecase';
import { RegistrarVisitaMapaUseCase } from '../application/registrar-visita-mapa.usecase';
import { PlanoMapa } from '../domain/ports/mapa.repository';
import { CrearPlanoDto, RegistrarVisitaMapaDto } from './dto/mapa.dto';
import { MapaErroresFilter } from './mapa-errores.filter';

const aPlano = (p: PlanoMapa, imagen: ImagenDelPlano | null): Plano => ({
  id: p.id,
  proyectoId: p.proyectoId,
  nombre: p.nombre,
  puntos: p.puntos,
  cerrado: p.cerrado,
  imagen,
});

@ApiTags('Fase 3 - Mapa Murino')
@ApiBearerAuth()
@UseFilters(MapaErroresFilter)
@Controller('mapa-murino')
export class PlanosMapaController {
  constructor(
    private readonly crearPlano: CrearPlanoUseCase,
    private readonly listarPlanos: ListarPlanosUseCase,
    private readonly listarVisitas: ListarVisitasPlanoUseCase,
    private readonly obtenerMapa: ObtenerMapaVisitaUseCase,
    private readonly registrarVisita: RegistrarVisitaMapaUseCase,
    private readonly estadoSync: ObtenerEstadoMapaSyncUseCase,
    private readonly imagen: LeerImagenPlanoUseCase,
    private readonly sedeInicialMapa: ObtenerSedeInicialUseCase,
  ) {}

  /** El mapa de la visita con la imagen con que se ve ese día (GAF-101); `null` en un plano de cuadrícula. */
  private async conImagen(mapa: MapaVisita): Promise<MapaVisita> {
    return { ...mapa, imagen: await this.imagen.paraFecha(mapa.planoId, mapa.fecha) };
  }

  @Get('sede-inicial')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Sede con que se abre el Mapa Murino en la web',
    description: 'La primera sede, por razón social del cliente y nombre de la sede, que tiene un plano con estaciones. `sede` es null si no hay ninguna.',
  })
  @ApiOkResponse({ description: 'Cliente y sede, o null' })
  async sedeInicial(): Promise<SedeInicialMapa> {
    return this.sedeInicialMapa.ejecutar();
  }

  @Post('proyectos/:proyectoId/planos')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Crear un plano del proyecto',
    description:
      'Un proyecto admite hasta 20 planos (409 al superarlos) y no repite nombres de plano. ' +
      'Si se envía `id` y ya existe en el mismo proyecto con el mismo nombre, devuelve 200 con el existente (idempotente). ' +
      'Un Técnico solo puede crear planos en proyectos donde es titular de al menos una visita activa o la sede tiene un servicio activo (403 en otro caso).',
  })
  @ApiParam({ name: 'proyectoId', description: 'UUID del proyecto' })
  @ApiResponse({ status: 200, description: 'Plano ya existente (idempotente por id y nombre)' })
  @ApiResponse({ status: 201, description: 'Plano creado' })
  @ApiResponse({ status: 400, description: 'Datos inválidos', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'El Técnico no es titular de una visita activa ni tiene un servicio activo en la sede' })
  @ApiResponse({ status: 404, description: 'Proyecto no encontrado', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'El proyecto ya tiene 20 planos, el nombre ya existe o el id choca con otro plano' })
  async crear(
    @Param('proyectoId', new ParseUUIDPipe()) proyectoId: string,
    @Body() dto: CrearPlanoDto,
    @UsuarioActual() usuario: TokenPayload,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<Plano> {
    const { plano, creado } = await this.crearPlano.ejecutarConEstado(proyectoId, dto, { id: usuario.id, cargo: usuario.cargo });
    if (!creado) res?.status(HttpStatus.OK);
    return aPlano(plano, creado ? null : await this.imagen.vigente(plano.id));
  }

  @Get('proyectos/:proyectoId/planos')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({ summary: 'Listar los planos de un proyecto' })
  @ApiParam({ name: 'proyectoId', description: 'UUID del proyecto' })
  @ApiResponse({ status: 404, description: 'Proyecto no encontrado', type: NotFoundErrorDto })
  async listar(@Param('proyectoId', new ParseUUIDPipe()) proyectoId: string): Promise<Plano[]> {
    const planos = await this.listarPlanos.ejecutar(proyectoId);
    return Promise.all(planos.map(async (p) => aPlano(p, await this.imagen.vigente(p.id))));
  }

  @Get('planos/:planoId/visitas')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({ summary: 'Visitas con registro de estaciones en el plano, de la más antigua a la más reciente' })
  @ApiParam({ name: 'planoId', description: 'UUID del plano' })
  @ApiResponse({ status: 404, description: 'Plano no encontrado', type: NotFoundErrorDto })
  async visitas(@Param('planoId', new ParseUUIDPipe()) planoId: string): Promise<VisitaDelPlano[]> {
    return this.listarVisitas.ejecutar(planoId);
  }

  @Get('planos/:planoId/visitas/:visitaId')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Mapa del plano tal como se vio en una visita',
    description:
      'Reconstruye el estado de cada estación (ícono, aura, posición, de dónde se reubicó, historial) al cierre de la visita, ' +
      'con la tabla resumen y la irradiación del aura. Si el plano tiene imagen, trae la versión con que se ve ese día (la primera ' +
      'para las visitas anteriores a ella); una estación que no se ubicó en esa versión toma su lugar en la versión posterior más ' +
      'cercana que la tenga (si no, la anterior más cercana) y llega con `posicionHeredada: true`.',
  })
  @ApiParam({ name: 'planoId', description: 'UUID del plano' })
  @ApiParam({ name: 'visitaId', description: 'UUID de la visita' })
  @ApiOkResponse({ description: 'Mapa de la visita' })
  @ApiResponse({ status: 404, description: 'Plano o visita sin registro', type: NotFoundErrorDto })
  async mapa(
    @Param('planoId', new ParseUUIDPipe()) planoId: string,
    @Param('visitaId', new ParseUUIDPipe()) visitaId: string,
  ): Promise<MapaVisita> {
    return this.conImagen(await this.obtenerMapa.ejecutar(planoId, visitaId));
  }

  @Put('planos/:planoId/visitas/:visitaId')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Registrar lo visto en el plano durante la visita',
    description:
      'Reemplaza el registro de la visita en ese plano (hasta 100 estaciones). La estación instalada no se inspecciona hasta la visita siguiente; ' +
      'una reubicada conserva su aura y guarda de dónde vino; una que no figura se considera retirada. ' +
      'Responde 409 si la visita está en revisión o si ya hay visitas posteriores con registro en el plano. ' +
      'Un Técnico registra el mapa de una visita de la que es titular, de una visita sin titular o de una en cuya inspección ya participa; ' +
      'la visita asignada a otro técnico responde 403 y la que ya tiene su inspección cerrada, 409, hasta que se la devuelvan. El titular de la visita no cambia al registrar.',
  })
  @ApiParam({ name: 'planoId', description: 'UUID del plano' })
  @ApiParam({ name: 'visitaId', description: 'UUID de la visita' })
  @ApiOkResponse({ description: 'Mapa resultante de la visita' })
  @ApiResponse({ status: 400, description: 'Datos inválidos o reglas del mapa incumplidas', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'La visita está asignada a otro técnico y el Técnico no participa en su inspección' })
  @ApiResponse({ status: 404, description: 'Plano o visita no encontrados', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'Límite de 100 estaciones, número ya usado, visita en revisión o visitas posteriores' })
  async registrar(
    @Param('planoId', new ParseUUIDPipe()) planoId: string,
    @Param('visitaId', new ParseUUIDPipe()) visitaId: string,
    @Body() dto: RegistrarVisitaMapaDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<MapaVisita> {
    return this.conImagen(await this.registrarVisita.ejecutar(planoId, visitaId, dto, { id: usuario.id, cargo: usuario.cargo }));
  }

  @Get('inspecciones/:inspeccionId/sincronizacion')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Cómo quedó en el mapa lo sincronizado de una inspección',
    description:
      'ACTUALIZADO: las estaciones sincronizadas ya figuran en el mapa de la visita. PENDIENTE: aún no; `motivos` dice por qué ' +
      '(falta el plano o la posición, faltan estaciones del plano, visita en revisión...). Lo sincronizado nunca se pierde: ' +
      'el mapa se recalcula con cada lote nuevo.',
  })
  @ApiParam({ name: 'inspeccionId', description: 'UUID de la inspección' })
  @ApiOkResponse({ description: 'Estado del mapa de la inspección' })
  @ApiResponse({ status: 403, description: 'El Técnico no participa en la inspección' })
  @ApiResponse({ status: 404, description: 'La inspección aún no sincronizó estaciones', type: NotFoundErrorDto })
  async sincronizacion(
    @Param('inspeccionId', new ParseUUIDPipe()) inspeccionId: string,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<EstadoMapaSync> {
    return this.estadoSync.ejecutar(inspeccionId, { id: usuario.id, cargo: usuario.cargo });
  }
}
