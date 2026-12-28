import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  CatalogoEtiquetasIdSchema,
  type CampoPersonalizado,
  type CatalogoEtiquetas,
  type CatalogoTexto as CatalogoTextoContrato,
  type ConfiguracionFormulario,
} from '@gafer/contracts';
import { NotFoundException } from '@nestjs/common';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { ActualizarVinculosCatalogoTextoUseCase } from '../application/actualizar-vinculos-catalogo-texto.usecase';
import { ActualizarCatalogoEtiquetasUseCase, ListarCatalogosEtiquetasUseCase } from '../application/catalogos-etiquetas.usecases';
import { CatalogosPersonalizadosUseCase } from '../application/catalogos-personalizados.usecase';
import {
  ActualizarCampoPersonalizadoUseCase,
  ListarCamposPersonalizadosUseCase,
  RegistrarCampoPersonalizadoUseCase,
} from '../application/campos-personalizados.usecases';
import { CatalogoTexto } from '../domain/catalogo-texto';
import {
  ActualizarCampoPersonalizadoDto,
  ActualizarCatalogoEtiquetasDto,
  ActualizarVinculosCatalogoTextoDto,
  AgregarOpcionPersonalizadaDto,
  CrearCampoPersonalizadoDto,
  EditarOpcionPersonalizadaDto,
} from './dto/formulario-configurable.dto';

function actorDe(usuario: TokenPayload) {
  return { actorId: usuario.id, actorUsuario: usuario.usuario, actorRol: usuario.cargo };
}

function idCatalogo(id: string) {
  const catalogo = CatalogoEtiquetasIdSchema.safeParse(id);
  if (!catalogo.success) throw new NotFoundException(`Catálogo de etiquetas '${id}' no encontrado`);
  return catalogo.data;
}

export function catalogoTextoAResponse(c: CatalogoTexto): CatalogoTextoContrato {
  const vinculos = c.vinculos ?? {};
  return {
    id: c.id as CatalogoTextoContrato['id'],
    titulo: c.titulo,
    items: c.items,
    soloAdministrador: c.soloAdministrador,
    ...(Object.keys(vinculos).length > 0 ? { vinculos } : {}),
  };
}

/**
 * Spec §4, §7.7 y §13 — lo editable del formulario de campo: vínculos de hallazgos y acciones, etiquetas de códigos
 * fijos y campos personalizados por bloque. Los catálogos de texto se editan en `MantenimientoController`.
 * §12: el Supervisor edita los catálogos de texto (y sus vínculos); etiquetas de códigos, opciones personalizadas y
 * campos del formulario son del Administrador.
 */
@ApiTags('Mantenimiento — Formulario de campo')
@ApiBearerAuth()
@Controller('mantenimiento')
export class FormularioConfigurableController {
  constructor(
    private readonly actualizarVinculos: ActualizarVinculosCatalogoTextoUseCase,
    private readonly listarEtiquetas: ListarCatalogosEtiquetasUseCase,
    private readonly actualizarEtiquetas: ActualizarCatalogoEtiquetasUseCase,
    private readonly listarCampos: ListarCamposPersonalizadosUseCase,
    private readonly registrarCampo: RegistrarCampoPersonalizadoUseCase,
    private readonly actualizarCampo: ActualizarCampoPersonalizadoUseCase,
    private readonly catalogosPersonalizados: CatalogosPersonalizadosUseCase,
  ) {}

  @Put('catalogos-texto/:id/vinculos')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Vincular hallazgos y acciones correctivas a tipos de servicio y hallazgos (§7.7)',
    description: 'Reemplaza todos los vínculos del catálogo. Un item sin vínculo se ofrece en todos los servicios.',
  })
  async vincular(
    @Param('id') id: string,
    @Body() dto: ActualizarVinculosCatalogoTextoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<CatalogoTextoContrato> {
    const catalogo = await this.actualizarVinculos.execute({ id, vinculos: dto.vinculos, ...actorDe(usuario) });
    return catalogoTextoAResponse(catalogo);
  }

  @Get('etiquetas-catalogo')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({ summary: 'Etiquetas editables de presentaciones de insumo, tipos de equipo y tipos de cebo' })
  etiquetas(): Promise<CatalogoEtiquetas[]> {
    return this.listarEtiquetas.execute();
  }

  @Put('etiquetas-catalogo/:id')
  // Presentaciones de insumo, tipos de equipo y de cebo son catálogos de códigos de insumos y equipos, no catálogos de
  // texto: los edita solo el Administrador (§12, «Supervisor: solo catálogos de texto»), como sus opciones personalizadas.
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Cambiar el texto y el orden de los códigos de un catálogo (solo Administrador)',
    description: 'Los códigos no se agregan ni se quitan. Los documentos ya cerrados conservan la etiqueta de entonces.',
  })
  async editarEtiquetas(
    @Param('id') id: string,
    @Body() dto: ActualizarCatalogoEtiquetasDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<CatalogoEtiquetas> {
    return this.actualizarEtiquetas.execute({ id: idCatalogo(id), opciones: dto.opciones, ...actorDe(usuario) });
  }

  @Get('catalogos-personalizados')
  @Roles('ADMINISTRADOR')
  @ApiOperation({ summary: 'Listar opciones personalizadas activas e inactivas' })
  opcionesPersonalizadas() {
    return this.catalogosPersonalizados.listar();
  }

  @Post('catalogos-personalizados/:id')
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Agregar una opción personalizada a un catálogo',
    description: 'Presentaciones de insumo y tipos de equipo; los tipos de cebo son una lista fija. Código de 2 a 40 letras, números o guiones bajos.',
  })
  agregarOpcionPersonalizada(
    @Param('id') id: string,
    @Body() dto: AgregarOpcionPersonalizadaDto,
    @UsuarioActual() usuario: TokenPayload,
  ) {
    return this.catalogosPersonalizados.agregar(idCatalogo(id), dto, actorDe(usuario));
  }

  @Patch('catalogos-personalizados/:id/:codigo')
  @Roles('ADMINISTRADOR')
  @ApiOperation({ summary: 'Renombrar o desactivar una opción personalizada' })
  editarOpcionPersonalizada(
    @Param('id') id: string,
    @Param('codigo') codigo: string,
    @Body() dto: EditarOpcionPersonalizadaDto,
    @UsuarioActual() usuario: TokenPayload,
  ) {
    return this.catalogosPersonalizados.editar(idCatalogo(id), codigo, dto, actorDe(usuario));
  }

  @Get('campos-personalizados')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({ summary: 'Campos que el Administrador agregó a los bloques del formulario (§4)' })
  @ApiQuery({ name: 'activos', required: false, description: 'true: solo los activos. El técnico recibe siempre solo los activos.' })
  campos(@Query('activos') activos: string | undefined, @UsuarioActual() usuario: TokenPayload): Promise<CampoPersonalizado[]> {
    return this.listarCampos.execute({ soloActivos: activos === 'true' || usuario.cargo === 'TECNICO_OPERADOR' });
  }

  @Post('campos-personalizados')
  @Roles('ADMINISTRADOR')
  @ApiOperation({ summary: 'Agregar un campo a un bloque del formulario de campo (solo Administrador)' })
  crearCampo(@Body() dto: CrearCampoPersonalizadoDto, @UsuarioActual() usuario: TokenPayload): Promise<CampoPersonalizado> {
    return this.registrarCampo.execute({ datos: dto, ...actorDe(usuario) });
  }

  @Patch('campos-personalizados/:id')
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Editar o desactivar un campo del formulario (solo Administrador)',
    description: 'Las inspecciones ya registradas conservan la etiqueta y el valor de entonces.',
  })
  editarCampo(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarCampoPersonalizadoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<CampoPersonalizado> {
    return this.actualizarCampo.execute({ id, cambios: dto, ...actorDe(usuario) });
  }

  @Get('configuracion-formulario')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiOperation({
    summary: 'Configuración del formulario de campo para la app (etiquetas y campos personalizados activos)',
    description: 'La app la guarda para armar el formulario sin señal. Los catálogos de texto se descargan con GET catalogos-texto?todos=true.',
  })
  async configuracion(): Promise<ConfiguracionFormulario> {
    const [etiquetas, camposPersonalizados] = await Promise.all([
      this.listarEtiquetas.execute(),
      this.listarCampos.execute({ soloActivos: true }),
    ]);
    return { etiquetas, camposPersonalizados };
  }
}
