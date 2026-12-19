import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  InternalServerErrorException,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PREFIJO_RESOLUCION_SANITARIA_PDF, TAMANO_MAXIMO_PDF_MANTENIMIENTO } from '@gafer/contracts';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import type { Transaction } from 'kysely';
import type { GaferDatabase } from '../../database/types';
import { instantaneaAuditable } from './instantanea-auditoria';

// Use Cases - Creación
import { RegistrarClienteUseCase } from '../application/registrar-cliente.usecase';
import { RegistrarProyectoUseCase } from '../application/registrar-proyecto.usecase';
import { RegistrarServicioContratadoUseCase } from '../application/registrar-servicio-contratado.usecase';
import { RegistrarInsumoUseCase } from '../application/registrar-insumo.usecase';
import { RegistrarEquipoUseCase } from '../application/registrar-equipo.usecase';
import { RegistrarPersonalUseCase } from '../application/registrar-personal.usecase';

// Use Cases - Ciclo de Vida y Actualización
import { ActualizarClienteUseCase } from '../application/actualizar-cliente.usecase';
import { DesactivarClienteUseCase } from '../application/desactivar-cliente.usecase';
import { ActivarClienteUseCase } from '../application/activar-cliente.usecase';
import { ActualizarProyectoUseCase } from '../application/actualizar-proyecto.usecase';
import { ActivarProyectoUseCase } from '../application/activar-proyecto.usecase';
import { DesactivarProyectoUseCase } from '../application/desactivar-proyecto.usecase';
import { ActualizarServicioContratadoUseCase } from '../application/actualizar-servicio-contratado.usecase';
import { ActivarServicioContratadoUseCase } from '../application/activar-servicio-contratado.usecase';
import { DesactivarServicioContratadoUseCase } from '../application/desactivar-servicio-contratado.usecase';
import { CambiarEstadoTrabajoServicioUseCase } from '../application/cambiar-estado-trabajo-servicio.usecase';
import { ActualizarInsumoUseCase } from '../application/actualizar-insumo.usecase';
import { DesactivarInsumoUseCase } from '../application/desactivar-insumo.usecase';
import { ActivarInsumoUseCase } from '../application/activar-insumo.usecase';
import { ActualizarEquipoUseCase } from '../application/actualizar-equipo.usecase';
import { ActualizarEstadoEquipoUseCase } from '../application/actualizar-estado-equipo.usecase';
import { ActualizarPersonalUseCase } from '../application/actualizar-personal.usecase';
import { DesactivarPersonalUseCase } from '../application/desactivar-personal.usecase';
import { ActivarPersonalUseCase } from '../application/activar-personal.usecase';
import { AsignarClavePersonalUseCase } from '../application/asignar-clave-personal.usecase';


// Use Cases - Catálogos de Texto, Configuración y Auditoría
import { ListarCatalogosTextoUseCase } from '../application/listar-catalogos-texto.usecase';
import { ObtenerCatalogoTextoUseCase } from '../application/obtener-catalogo-texto.usecase';
import { ActualizarCatalogoTextoUseCase } from '../application/actualizar-catalogo-texto.usecase';
import { AgregarItemCatalogoTextoUseCase } from '../application/agregar-item-catalogo-texto.usecase';
import { ObtenerConfiguracionUseCase } from '../application/obtener-configuracion.usecase';
import { ActualizarConfiguracionUseCase } from '../application/actualizar-configuracion.usecase';
import { ConsultarAuditoriaUseCase } from '../application/consultar-auditoria.usecase';
import { insumoAResponse } from './dto/insumo-response.mapper';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';

// Ports
import {
  CLIENTE_REPOSITORY,
  ClienteRepository,
} from '../domain/ports/cliente.repository';
import {
  PROYECTO_REPOSITORY,
  ProyectoRepository,
} from '../domain/ports/proyecto.repository';
import {
  SERVICIO_CONTRATADO_REPOSITORY,
  ServicioContratadoRepository,
} from '../domain/ports/servicio-contratado.repository';
import {
  INSUMO_REPOSITORY,
  InsumoRepository,
} from '../domain/ports/insumo.repository';
import {
  EQUIPO_REPOSITORY,
  EquipoRepository,
} from '../domain/ports/equipo.repository';
import {
  PERSONAL_REPOSITORY,
  PersonalRepository,
} from '../domain/ports/personal.repository';
import { Moneda, ServicioContratado } from '../domain/servicio-contratado';

// S3 Storage
import { S3StorageService } from '../../shared/infrastructure/storage/s3-storage.service';
import { AutorizarEvidenciaUseCase } from '../application/autorizar-evidencia.usecase';
import { ConfirmarEvidenciaUseCase } from '../application/confirmar-evidencia.usecase';

// DTOs Request
import {
  CrearClienteDto,
  ActualizarClienteDto,
  CrearProyectoDto,
  ActualizarProyectoDto,
  CrearServicioContratadoDto,
  ActualizarServicioContratadoDto,
  CambiarEstadoTrabajoServicioDto,
  CrearInsumoDto,
  ActualizarInsumoDto,
  CrearEquipoDto,
  ActualizarEquipoDto,
  CambiarEstadoEquipoDto,
  CrearPersonalDto,
  ActualizarPersonalDto,
  AsignarClavePersonalDto,

  GenerarUploadUrlDto,
  ConfirmarEvidenciaDto,
  GenerarDownloadUrlDto,
  ActualizarCatalogoTextoDto,
  AgregarItemCatalogoTextoDto,
  ActualizarConfiguracionDto,
  ConsultaAuditoriaDto,
  esClaveResolucionSanitaria,
} from './dto/mantenimiento.dto';
import { PaginacionQueryDto } from '../../shared/infrastructure/dto/paginacion.dto';
import { fechaHoyLima } from '../../shared/fecha-hoy';

// DTOs Response
import {
  ClienteResponseDto,
  ClienteDetalleResponseDto,
  ClientePaginadoResponseDto,
  ProyectoResponseDto,
  ServicioContratadoResponseDto,
  InsumoResponseDto,
  InsumoPaginadoResponseDto,
  EquipoResponseDto,
  EquipoPaginadoResponseDto,
  PersonalResponseDto,
  PersonalPaginadoResponseDto,
  UploadUrlResponseDto,
  EvidenciaConfirmadaResponseDto,
  DownloadUrlResponseDto,
  EstadoSimpleResponseDto,
  CatalogoTextoResponseDto,
  ConfiguracionSistemaResponseDto,
  AuditoriaPaginadaResponseDto,
} from './dto/mantenimiento-response.dto';

// Documentation Decorators (applyDecorators)
import {
  ApiCrearClienteDoc,
  ApiListarClientesDoc,
  ApiObtenerClienteDoc,
  ApiActualizarClienteDoc,
  ApiDesactivarClienteDoc,
  ApiActivarClienteDoc,
  ApiCrearProyectoDoc,
  ApiListarProyectosPorClienteDoc,
  ApiObtenerProyectoDoc,
  ApiActualizarProyectoDoc,
  ApiDesactivarProyectoDoc,
  ApiActivarProyectoDoc,
  ApiCrearServicioContratadoDoc,
  ApiListarServiciosPorProyectoDoc,
  ApiObtenerServicioContratadoDoc,
  ApiActualizarServicioContratadoDoc,
  ApiDesactivarServicioContratadoDoc,
  ApiActivarServicioContratadoDoc,
  ApiCambiarEstadoTrabajoServicioDoc,
  ApiCrearInsumoDoc,
  ApiListarInsumosDoc,
  ApiObtenerInsumoDoc,
  ApiActualizarInsumoDoc,
  ApiDesactivarInsumoDoc,
  ApiActivarInsumoDoc,
  ApiCrearEquipoDoc,
  ApiListarEquiposDoc,
  ApiObtenerEquipoDoc,
  ApiActualizarEquipoDoc,
  ApiCambiarEstadoEquipoDoc,
  ApiCrearPersonalDoc,
  ApiListarPersonalDoc,
  ApiObtenerPersonalDoc,
  ApiActualizarPersonalDoc,
  ApiDesactivarPersonalDoc,
  ApiActivarPersonalDoc,
  ApiAsignarClavePersonalDoc,

  ApiGenerarUploadUrlDoc,
  ApiConfirmarEvidenciaDoc,
  ApiGenerarDownloadUrlDoc,
  ApiListarCatalogosTextoDoc,
  ApiObtenerCatalogoTextoDoc,
  ApiActualizarCatalogoTextoDoc,
  ApiAgregarItemCatalogoTextoDoc,
  ApiObtenerConfiguracionDoc,
  ApiActualizarConfiguracionDoc,
  ApiConsultarAuditoriaDoc,
} from './mantenimiento.controller.doc';

@ApiTags('Mantenimiento')
@ApiBearerAuth()
@Controller('mantenimiento')
export class MantenimientoController {
  constructor(
    private readonly registrarClienteUseCase: RegistrarClienteUseCase,
    private readonly actualizarClienteUseCase: ActualizarClienteUseCase,
    private readonly desactivarClienteUseCase: DesactivarClienteUseCase,
    private readonly activarClienteUseCase: ActivarClienteUseCase,
    private readonly registrarProyectoUseCase: RegistrarProyectoUseCase,
    private readonly actualizarProyectoUseCase: ActualizarProyectoUseCase,
    private readonly activarProyectoUseCase: ActivarProyectoUseCase,
    private readonly desactivarProyectoUseCase: DesactivarProyectoUseCase,
    private readonly registrarServicioContratadoUseCase: RegistrarServicioContratadoUseCase,
    private readonly actualizarServicioContratadoUseCase: ActualizarServicioContratadoUseCase,
    private readonly activarServicioContratadoUseCase: ActivarServicioContratadoUseCase,
    private readonly desactivarServicioContratadoUseCase: DesactivarServicioContratadoUseCase,
    private readonly cambiarEstadoTrabajoServicioUseCase: CambiarEstadoTrabajoServicioUseCase,
    private readonly registrarInsumoUseCase: RegistrarInsumoUseCase,
    private readonly actualizarInsumoUseCase: ActualizarInsumoUseCase,
    private readonly desactivarInsumoUseCase: DesactivarInsumoUseCase,
    private readonly activarInsumoUseCase: ActivarInsumoUseCase,
    private readonly registrarEquipoUseCase: RegistrarEquipoUseCase,
    private readonly actualizarEquipoUseCase: ActualizarEquipoUseCase,
    private readonly actualizarEstadoEquipoUseCase: ActualizarEstadoEquipoUseCase,
    private readonly registrarPersonalUseCase: RegistrarPersonalUseCase,
    private readonly actualizarPersonalUseCase: ActualizarPersonalUseCase,
    private readonly desactivarPersonalUseCase: DesactivarPersonalUseCase,
    private readonly activarPersonalUseCase: ActivarPersonalUseCase,
    private readonly asignarClavePersonalUseCase: AsignarClavePersonalUseCase,

    private readonly listarCatalogosTextoUseCase: ListarCatalogosTextoUseCase,
    private readonly obtenerCatalogoTextoUseCase: ObtenerCatalogoTextoUseCase,
    private readonly actualizarCatalogoTextoUseCase: ActualizarCatalogoTextoUseCase,
    private readonly agregarItemCatalogoTextoUseCase: AgregarItemCatalogoTextoUseCase,
    private readonly obtenerConfiguracionUseCase: ObtenerConfiguracionUseCase,
    private readonly actualizarConfiguracionUseCase: ActualizarConfiguracionUseCase,
    private readonly consultarAuditoriaUseCase: ConsultarAuditoriaUseCase,
    @Inject(CLIENTE_REPOSITORY)
    private readonly clienteRepo: ClienteRepository,
    @Inject(PROYECTO_REPOSITORY)
    private readonly proyectoRepo: ProyectoRepository,
    @Inject(SERVICIO_CONTRATADO_REPOSITORY)
    private readonly servicioRepo: ServicioContratadoRepository,
    @Inject(INSUMO_REPOSITORY)
    private readonly insumoRepo: InsumoRepository,
    @Inject(EQUIPO_REPOSITORY)
    private readonly equipoRepo: EquipoRepository,
    @Inject(PERSONAL_REPOSITORY)
    private readonly personalRepo: PersonalRepository,
    private readonly storageService: S3StorageService,
    private readonly autorizarEvidencia: AutorizarEvidenciaUseCase,
    private readonly confirmarEvidencia: ConfirmarEvidenciaUseCase,
    @Optional() private readonly auditoria?: AuditoriaService,
  ) {}

  // ==========================================
  // CLIENTES
  // ==========================================

  @Post('clientes')
  @Roles('ADMINISTRADOR')
  @ApiCrearClienteDoc()
  async crearCliente(
    @Body() dto: CrearClienteDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<ClienteResponseDto> {
    const cliente = await this.registrarClienteUseCase.execute(dto);
    await this.auditar(usuario, 'CREAR_CLIENTE', 'cliente', null, cliente);
    return {
      id: cliente.id,
      razonSocial: cliente.razonSocial,
      ruc: cliente.ruc,
      codigoCorto: cliente.codigoCorto,
      estado: cliente.getEstado(),
      giroNegocio: cliente.giroNegocio,
      contactoNombre: cliente.contactoNombre,
      contactoTelefono: cliente.contactoTelefono,
      contactoCorreo: cliente.contactoCorreo,
    };
  }

  @Get('clientes')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiListarClientesDoc()
  async listarClientes(
    @Query() query?: PaginacionQueryDto,
  ): Promise<ClientePaginadoResponseDto> {
    const { limit = 20, offset = 0, busqueda } = query ?? {};
    let clientes = await this.clienteRepo.listarTodos();

    if (busqueda && busqueda.trim()) {
      const q = busqueda.trim().toLowerCase();
      clientes = clientes.filter(
        (c) =>
          c.razonSocial.toLowerCase().includes(q) ||
          c.ruc.includes(q) ||
          c.codigoCorto.toLowerCase().includes(q),
      );
    }

    const total = clientes.length;
    const paginados = clientes.slice(offset, offset + limit);

    return {
      total,
      limit,
      offset,
      items: paginados.map((c) => ({
        id: c.id,
        razonSocial: c.razonSocial,
        ruc: c.ruc,
        codigoCorto: c.codigoCorto,
        estado: c.getEstado(),
        giroNegocio: c.giroNegocio,
        contactoNombre: c.contactoNombre,
        contactoTelefono: c.contactoTelefono,
        contactoCorreo: c.contactoCorreo,
      })),
    };
  }

  @Get('clientes/:id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiObtenerClienteDoc()
  async obtenerCliente(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<ClienteDetalleResponseDto> {
    const cliente = await this.clienteRepo.buscarPorId(id);
    if (!cliente) {
      throw new NotFoundException(`Cliente ${id} no encontrado`);
    }
    return {
      id: cliente.id,
      razonSocial: cliente.razonSocial,
      ruc: cliente.ruc,
      codigoCorto: cliente.codigoCorto,
      direccionFiscal: cliente.direccionFiscal,
      giroNegocio: cliente.giroNegocio,
      contactoNombre: cliente.contactoNombre,
      contactoCargo: cliente.contactoCargo,
      contactoTelefono: cliente.contactoTelefono,
      contactoCorreo: cliente.contactoCorreo,
      estado: cliente.getEstado(),
      camposExtra: cliente.camposExtra,
    };
  }

  @Patch('clientes/:id')
  @Roles('ADMINISTRADOR')
  @ApiActualizarClienteDoc()
  async actualizarCliente(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ActualizarClienteDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<ClienteDetalleResponseDto> {
    const anterior = instantaneaAuditable(await this.clienteRepo.buscarPorId(id));
    const cliente = await this.actualizarClienteUseCase.execute({
      id,
      ...dto,
    });
    await this.auditar(usuario, 'ACTUALIZAR_CLIENTE', 'cliente', anterior, cliente);
    return {
      id: cliente.id,
      razonSocial: cliente.razonSocial,
      ruc: cliente.ruc,
      codigoCorto: cliente.codigoCorto,
      direccionFiscal: cliente.direccionFiscal,
      giroNegocio: cliente.giroNegocio,
      contactoNombre: cliente.contactoNombre,
      contactoCargo: cliente.contactoCargo,
      contactoTelefono: cliente.contactoTelefono,
      contactoCorreo: cliente.contactoCorreo,
      estado: cliente.getEstado(),
      camposExtra: cliente.camposExtra,
    };
  }

  @Patch('clientes/:id/desactivar')
  @Roles('ADMINISTRADOR')
  @ApiDesactivarClienteDoc()
  async desactivarCliente(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.clienteRepo.buscarPorId(id));
    const cliente = await this.desactivarClienteUseCase.execute(id);
    await this.auditar(usuario, 'DESACTIVAR_CLIENTE', 'cliente', anterior, cliente);
    return { id: cliente.id, estado: cliente.getEstado() };
  }

  @Patch('clientes/:id/activar')
  @Roles('ADMINISTRADOR')
  @ApiActivarClienteDoc()
  async activarCliente(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.clienteRepo.buscarPorId(id));
    const cliente = await this.activarClienteUseCase.execute(id);
    await this.auditar(usuario, 'ACTIVAR_CLIENTE', 'cliente', anterior, cliente);
    return { id: cliente.id, estado: cliente.getEstado() };
  }

  // ==========================================
  // SEDES / PROYECTOS
  // ==========================================

  @Post('proyectos')
  @Roles('ADMINISTRADOR')
  @ApiCrearProyectoDoc()
  async crearProyecto(
    @Body() dto: CrearProyectoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<ProyectoResponseDto> {
    const proyecto = await this.registrarProyectoUseCase.execute(dto);
    await this.auditar(usuario, 'CREAR_PROYECTO', 'proyecto', null, proyecto);
    return this.mapProyectoResponse(proyecto);
  }

  @Get('proyectos/cliente/:clienteId')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiListarProyectosPorClienteDoc()
  async listarProyectosPorCliente(
    @Param('clienteId', new ParseUUIDPipe({ version: '4' })) clienteId: string,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ProyectoResponseDto[]> {
    const proyectos = await this.proyectoRepo.buscarPorClienteId(clienteId);
    return proyectos.map((p) => this.mapProyectoResponse(p, this.puedeVerMontos(usuario)));
  }

  @Get('proyectos/:id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiObtenerProyectoDoc()
  async obtenerProyecto(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ProyectoResponseDto> {
    const proyecto = await this.proyectoRepo.buscarPorId(id);
    if (!proyecto) {
      throw new NotFoundException(`Sede/Proyecto ${id} no encontrado`);
    }
    return this.mapProyectoResponse(proyecto, this.puedeVerMontos(usuario));
  }

  @Patch('proyectos/:id')
  @Roles('ADMINISTRADOR')
  @ApiActualizarProyectoDoc()
  async actualizarProyecto(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ActualizarProyectoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<ProyectoResponseDto> {
    const anterior = instantaneaAuditable(await this.proyectoRepo.buscarPorId(id));
    const proyecto = await this.actualizarProyectoUseCase.execute({
      id,
      ...dto,
    });
    await this.auditar(usuario, 'ACTUALIZAR_PROYECTO', 'proyecto', anterior, proyecto);
    return this.mapProyectoResponse(proyecto);
  }

  @Patch('proyectos/:id/desactivar')
  @Roles('ADMINISTRADOR')
  @ApiDesactivarProyectoDoc()
  async desactivarProyecto(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.proyectoRepo.buscarPorId(id));
    const proyecto = await this.desactivarProyectoUseCase.execute(id);
    await this.auditar(usuario, 'DESACTIVAR_PROYECTO', 'proyecto', anterior, proyecto);
    return { id: proyecto.id, estado: proyecto.getEstado() };
  }

  @Patch('proyectos/:id/activar')
  @Roles('ADMINISTRADOR')
  @ApiActivarProyectoDoc()
  async activarProyecto(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.proyectoRepo.buscarPorId(id));
    const proyecto = await this.activarProyectoUseCase.execute(id);
    await this.auditar(usuario, 'ACTIVAR_PROYECTO', 'proyecto', anterior, proyecto);
    return { id: proyecto.id, estado: proyecto.getEstado() };
  }

  /** Los montos pactados con el cliente solo los ven ADMINISTRADOR y SUPERVISOR; el técnico no (GAF-105). */
  private puedeVerMontos(usuario: TokenPayload): boolean {
    return usuario.cargo !== 'TECNICO_OPERADOR';
  }

  private mapProyectoResponse(
    p: {
      id: string;
      clienteId: string;
      nombre: string;
      direccionSede: string;
      distrito: string;
      provincia: string;
      departamento: string;
      contactoNombre: string;
      contactoCargo: string;
      contactoTelefono: string;
      getEstado: () => 'ACTIVO' | 'INACTIVO';
      observaciones: string | null;
      montoPresupuestado?: number | null;
      moneda?: Moneda | null;
    },
    incluirMontos = true,
  ): ProyectoResponseDto {
    const montos = incluirMontos ? { montoPresupuestado: p.montoPresupuestado ?? null, moneda: p.moneda ?? null } : {};
    return {
      id: p.id,
      clienteId: p.clienteId,
      nombre: p.nombre,
      direccionSede: p.direccionSede,
      distrito: p.distrito,
      provincia: p.provincia,
      departamento: p.departamento,
      contactoNombre: p.contactoNombre,
      contactoCargo: p.contactoCargo,
      contactoTelefono: p.contactoTelefono,
      estado: p.getEstado(),
      observaciones: p.observaciones,
      ...montos,
    };
  }

  // ==========================================
  // SERVICIOS CONTRATADOS
  // ==========================================

  @Post('servicios-contratados')
  @Roles('ADMINISTRADOR')
  @ApiCrearServicioContratadoDoc()
  async crearServicioContratado(
    @Body() dto: CrearServicioContratadoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<ServicioContratadoResponseDto> {
    const servicio = await this.registrarServicioContratadoUseCase.execute(dto);
    await this.auditar(usuario, 'CREAR_SERVICIO_CONTRATADO', 'servicio_contratado', null, servicio);
    return this.mapServicioResponse(servicio);
  }

  @Get('servicios-contratados/proyecto/:proyectoId')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiListarServiciosPorProyectoDoc()
  async listarServiciosPorProyecto(
    @Param('proyectoId', new ParseUUIDPipe({ version: '4' })) proyectoId: string,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ServicioContratadoResponseDto[]> {
    const servicios = await this.servicioRepo.buscarPorProyectoId(proyectoId);
    return servicios.map((s) => this.mapServicioResponse(s, this.puedeVerMontos(usuario)));
  }

  @Get('servicios-contratados/:id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiObtenerServicioContratadoDoc()
  async obtenerServicioContratado(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ServicioContratadoResponseDto> {
    const servicio = await this.servicioRepo.buscarPorId(id);
    if (!servicio) {
      throw new NotFoundException(`Servicio contratado ${id} no encontrado`);
    }
    return this.mapServicioResponse(servicio, this.puedeVerMontos(usuario));
  }

  @Patch('servicios-contratados/:id')
  @Roles('ADMINISTRADOR')
  @ApiActualizarServicioContratadoDoc()
  async actualizarServicioContratado(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ActualizarServicioContratadoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<ServicioContratadoResponseDto> {
    const anterior = instantaneaAuditable(await this.servicioRepo.buscarPorId(id));
    const servicio = await this.actualizarServicioContratadoUseCase.execute({
      id,
      ...dto,
    });
    await this.auditar(usuario, 'ACTUALIZAR_SERVICIO_CONTRATADO', 'servicio_contratado', anterior, servicio);
    return this.mapServicioResponse(servicio);
  }

  @Patch('servicios-contratados/:id/desactivar')
  @Roles('ADMINISTRADOR')
  @ApiDesactivarServicioContratadoDoc()
  async desactivarServicioContratado(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.servicioRepo.buscarPorId(id));
    const servicio = await this.desactivarServicioContratadoUseCase.execute(id);
    await this.auditar(usuario, 'DESACTIVAR_SERVICIO_CONTRATADO', 'servicio_contratado', anterior, servicio);
    return { id: servicio.id, estado: servicio.getEstado() };
  }

  @Patch('servicios-contratados/:id/activar')
  @Roles('ADMINISTRADOR')
  @ApiActivarServicioContratadoDoc()
  async activarServicioContratado(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.servicioRepo.buscarPorId(id));
    const servicio = await this.activarServicioContratadoUseCase.execute(id);
    await this.auditar(usuario, 'ACTIVAR_SERVICIO_CONTRATADO', 'servicio_contratado', anterior, servicio);
    return { id: servicio.id, estado: servicio.getEstado() };
  }

  /** GAF-99: estado del trabajo (aparte de activar / desactivar); el actor sale del token y queda en la auditoría. */
  @Patch('servicios-contratados/:id/estado')
  @Roles('ADMINISTRADOR')
  @ApiCambiarEstadoTrabajoServicioDoc()
  async cambiarEstadoTrabajoServicio(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CambiarEstadoTrabajoServicioDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ServicioContratadoResponseDto> {
    const servicio = await this.cambiarEstadoTrabajoServicioUseCase.execute({
      id,
      estado: dto.estado,
      motivo: dto.motivo,
      ...this.resolverActor(usuario),
    });
    return this.mapServicioResponse(servicio);
  }

  private mapServicioResponse(s: ServicioContratado, incluirMontos = true): ServicioContratadoResponseDto {
    const montos = incluirMontos ? { monto: s.monto ?? null, moneda: s.moneda ?? null } : {};
    return {
      id: s.id,
      proyectoId: s.proyectoId,
      tipoServicio: s.tipoServicio,
      frecuencia: s.frecuencia,
      areaTotalM2: s.areaTotalM2,
      areaTratarM2: s.areaTratarM2,
      insumosAutorizados: s.insumosAutorizados,
      equiposAutorizados: s.equiposAutorizados,
      dosisReferencial: s.dosisReferencial,
      requiereCertificado: s.requiereCertificado,
      vigenciaDias: s.vigenciaDias,
      ...montos,
      estado: s.getEstado(),
      estadoTrabajo: s.getEstadoTrabajo(),
      estadoVisible: s.getEstadoVisible(fechaHoyLima()),
      fechaProgramada: s.getFechaProgramada(),
    };
  }

  // ==========================================
  // INSUMOS QUÍMICOS
  // ==========================================

  @Post('insumos')
  @Roles('ADMINISTRADOR')
  @ApiCrearInsumoDoc()
  async crearInsumo(
    @Body() dto: CrearInsumoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<InsumoResponseDto> {
    const insumo = await this.registrarInsumoUseCase.execute(dto);
    await this.auditar(usuario, 'CREAR_INSUMO', 'insumo', null, insumo);
    return insumoAResponse(insumo);
  }

  @Get('insumos')
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiListarInsumosDoc()
  async listarInsumos(
    @Query() query?: PaginacionQueryDto,
  ): Promise<InsumoPaginadoResponseDto> {
    const { limit = 20, offset = 0, busqueda } = query ?? {};
    let insumos = await this.insumoRepo.listarTodos();

    if (busqueda && busqueda.trim()) {
      const q = busqueda.trim().toLowerCase();
      insumos = insumos.filter(
        (i) =>
          i.nombreComercial.toLowerCase().includes(q) ||
          i.principioActivo.toLowerCase().includes(q) ||
          i.registroDigesa.toLowerCase().includes(q),
      );
    }

    const total = insumos.length;
    const paginados = insumos.slice(offset, offset + limit);

    return {
      total,
      limit,
      offset,
      items: paginados.map(insumoAResponse),
    };
  }

  @Get('insumos/:id')
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiObtenerInsumoDoc()
  async obtenerInsumo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<InsumoResponseDto> {
    const insumo = await this.insumoRepo.buscarPorId(id);
    if (!insumo) {
      throw new NotFoundException(`Insumo con ID ${id} no encontrado`);
    }
    return insumoAResponse(insumo);
  }

  @Patch('insumos/:id')
  @Roles('ADMINISTRADOR')
  @ApiActualizarInsumoDoc()
  async actualizarInsumo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ActualizarInsumoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<InsumoResponseDto> {
    const anterior = instantaneaAuditable(await this.insumoRepo.buscarPorId(id));
    const insumo = await this.actualizarInsumoUseCase.execute({
      id,
      ...dto,
    });
    await this.auditar(usuario, 'ACTUALIZAR_INSUMO', 'insumo', anterior, insumo);
    return insumoAResponse(insumo);
  }

  @Patch('insumos/:id/desactivar')
  @Roles('ADMINISTRADOR')
  @ApiDesactivarInsumoDoc()
  async desactivarInsumo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.insumoRepo.buscarPorId(id));
    const insumo = await this.desactivarInsumoUseCase.execute(id);
    await this.auditar(usuario, 'DESACTIVAR_INSUMO', 'insumo', anterior, insumo);
    return { id: insumo.id, estado: insumo.getEstado() };
  }

  @Patch('insumos/:id/activar')
  @Roles('ADMINISTRADOR')
  @ApiActivarInsumoDoc()
  async activarInsumo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.insumoRepo.buscarPorId(id));
    const insumo = await this.activarInsumoUseCase.execute(id);
    await this.auditar(usuario, 'ACTIVAR_INSUMO', 'insumo', anterior, insumo);
    return { id: insumo.id, estado: insumo.getEstado() };
  }

  // ==========================================
  // EQUIPOS OPERATIVOS
  // ==========================================

  @Post('equipos')
  @Roles('ADMINISTRADOR')
  @ApiCrearEquipoDoc()
  async crearEquipo(
    @Body() dto: CrearEquipoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EquipoResponseDto> {
    const equipo = await this.registrarEquipoUseCase.execute(dto);
    await this.auditar(usuario, 'CREAR_EQUIPO', 'equipo', null, equipo);
    return {
      id: equipo.id,
      codigoInterno: equipo.codigoInterno,
      nombre: equipo.nombre,
      tipo: equipo.tipo,
      marcaModelo: equipo.marcaModelo,
      estadoOperativo: equipo.getEstadoOperativo(),
      fechaAdquisicion: equipo.fechaAdquisicion,
      ultimoMantenimiento: equipo.ultimoMantenimiento,
      proximoMantenimiento: equipo.proximoMantenimiento,
    };
  }

  @Get('equipos')
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiListarEquiposDoc()
  async listarEquipos(
    @Query() query?: PaginacionQueryDto,
  ): Promise<EquipoPaginadoResponseDto> {
    const { limit = 20, offset = 0, busqueda } = query ?? {};
    let equipos = await this.equipoRepo.listarTodos();

    if (busqueda && busqueda.trim()) {
      const q = busqueda.trim().toLowerCase();
      equipos = equipos.filter(
        (e) =>
          e.nombre.toLowerCase().includes(q) ||
          e.codigoInterno.toLowerCase().includes(q) ||
          e.tipo.toLowerCase().includes(q),
      );
    }

    const total = equipos.length;
    const paginados = equipos.slice(offset, offset + limit);

    return {
      total,
      limit,
      offset,
      items: paginados.map((e) => ({
        id: e.id,
        codigoInterno: e.codigoInterno,
        nombre: e.nombre,
        tipo: e.tipo,
        marcaModelo: e.marcaModelo,
        estadoOperativo: e.getEstadoOperativo(),
        fechaAdquisicion: e.fechaAdquisicion,
        ultimoMantenimiento: e.ultimoMantenimiento,
        proximoMantenimiento: e.proximoMantenimiento,
      })),
    };
  }

  @Get('equipos/:id')
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiObtenerEquipoDoc()
  async obtenerEquipo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<EquipoResponseDto> {
    const equipo = await this.equipoRepo.buscarPorId(id);
    if (!equipo) {
      throw new NotFoundException(`Equipo con ID ${id} no encontrado`);
    }
    return {
      id: equipo.id,
      codigoInterno: equipo.codigoInterno,
      nombre: equipo.nombre,
      tipo: equipo.tipo,
      marcaModelo: equipo.marcaModelo,
      estadoOperativo: equipo.getEstadoOperativo(),
      fechaAdquisicion: equipo.fechaAdquisicion,
      ultimoMantenimiento: equipo.ultimoMantenimiento,
      proximoMantenimiento: equipo.proximoMantenimiento,
    };
  }

  @Patch('equipos/:id')
  @Roles('ADMINISTRADOR')
  @ApiActualizarEquipoDoc()
  async actualizarEquipo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ActualizarEquipoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EquipoResponseDto> {
    const anterior = instantaneaAuditable(await this.equipoRepo.buscarPorId(id));
    const equipo = await this.actualizarEquipoUseCase.execute({
      id,
      ...dto,
    });
    await this.auditar(usuario, 'ACTUALIZAR_EQUIPO', 'equipo', anterior, equipo);
    return {
      id: equipo.id,
      codigoInterno: equipo.codigoInterno,
      nombre: equipo.nombre,
      tipo: equipo.tipo,
      marcaModelo: equipo.marcaModelo,
      estadoOperativo: equipo.getEstadoOperativo(),
      fechaAdquisicion: equipo.fechaAdquisicion,
      ultimoMantenimiento: equipo.ultimoMantenimiento,
      proximoMantenimiento: equipo.proximoMantenimiento,
    };
  }

  @Patch('equipos/:id/estado')
  @Roles('ADMINISTRADOR')
  @ApiCambiarEstadoEquipoDoc()
  async cambiarEstadoEquipo(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CambiarEstadoEquipoDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EquipoResponseDto> {
    const anterior = instantaneaAuditable(await this.equipoRepo.buscarPorId(id));
    const equipo = await this.actualizarEstadoEquipoUseCase.execute(
      id,
      dto.estadoOperativo,
    );
    await this.auditar(usuario, 'CAMBIAR_ESTADO_EQUIPO', 'equipo', anterior, equipo);
    return {
      id: equipo.id,
      codigoInterno: equipo.codigoInterno,
      nombre: equipo.nombre,
      tipo: equipo.tipo,
      marcaModelo: equipo.marcaModelo,
      estadoOperativo: equipo.getEstadoOperativo(),
      fechaAdquisicion: equipo.fechaAdquisicion,
      ultimoMantenimiento: equipo.ultimoMantenimiento,
      proximoMantenimiento: equipo.proximoMantenimiento,
    };
  }

  // ==========================================
  // PERSONAL TÉCNICO Y SUPERVISORES
  // ==========================================

  @Post('personal')
  @Roles('ADMINISTRADOR')
  @ApiCrearPersonalDoc()
  async crearPersonal(
    @Body() dto: CrearPersonalDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<PersonalResponseDto> {
    const personal = await this.registrarPersonalUseCase.execute(dto);
    await this.auditar(usuario, 'CREAR_PERSONAL', 'personal', null, personal);
    return {
      id: personal.id,
      dni: personal.dni,
      nombres: personal.nombres,
      apellidos: personal.apellidos,
      cargo: personal.cargo,
      telefono: personal.telefono,
      usuario: personal.usuario,
      estado: personal.getEstado(),
    };
  }

  @Get('personal')
  @Roles('ADMINISTRADOR')
  @ApiListarPersonalDoc()
  async listarPersonal(
    @Query() query?: PaginacionQueryDto,
  ): Promise<PersonalPaginadoResponseDto> {
    const { limit = 20, offset = 0, busqueda } = query ?? {};
    let lista = await this.personalRepo.listarTodos();

    if (busqueda && busqueda.trim()) {
      const q = busqueda.trim().toLowerCase();
      lista = lista.filter(
        (p) =>
          p.nombres.toLowerCase().includes(q) ||
          p.apellidos.toLowerCase().includes(q) ||
          p.dni.includes(q),
      );
    }

    const total = lista.length;
    const paginados = lista.slice(offset, offset + limit);

    return {
      total,
      limit,
      offset,
      items: paginados.map((p) => ({
        id: p.id,
        dni: p.dni,
        nombres: p.nombres,
        apellidos: p.apellidos,
        cargo: p.cargo,
        telefono: p.telefono,
        usuario: p.usuario,
        estado: p.getEstado(),
      })),
    };
  }

  @Get('personal/:id')
  @Roles('ADMINISTRADOR')
  @ApiObtenerPersonalDoc()
  async obtenerPersonal(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<PersonalResponseDto> {
    const personal = await this.personalRepo.buscarPorId(id);
    if (!personal) {
      throw new NotFoundException(`Personal con ID ${id} no encontrado`);
    }
    return {
      id: personal.id,
      dni: personal.dni,
      nombres: personal.nombres,
      apellidos: personal.apellidos,
      cargo: personal.cargo,
      telefono: personal.telefono,
      usuario: personal.usuario,
      estado: personal.getEstado(),
    };
  }

  @Patch('personal/:id')
  @Roles('ADMINISTRADOR')
  @ApiActualizarPersonalDoc()
  async actualizarPersonal(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ActualizarPersonalDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<PersonalResponseDto> {
    const anterior = instantaneaAuditable(await this.personalRepo.buscarPorId(id));
    const personal = await this.actualizarPersonalUseCase.execute({ id, ...dto }, (nuevo, trx) =>
      this.auditar(usuario, 'ACTUALIZAR_PERSONAL', 'personal', anterior, nuevo, trx),
    );
    return {
      id: personal.id,
      dni: personal.dni,
      nombres: personal.nombres,
      apellidos: personal.apellidos,
      cargo: personal.cargo,
      telefono: personal.telefono,
      usuario: personal.usuario,
      estado: personal.getEstado(),
    };
  }

  @Patch('personal/:id/desactivar')
  @Roles('ADMINISTRADOR')
  @ApiDesactivarPersonalDoc()
  async desactivarPersonal(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.personalRepo.buscarPorId(id));
    const personal = await this.desactivarPersonalUseCase.execute(id);
    await this.auditar(usuario, 'DESACTIVAR_PERSONAL', 'personal', anterior, personal);
    return { id: personal.id, estado: personal.getEstado() };
  }

  @Patch('personal/:id/activar')
  @Roles('ADMINISTRADOR')
  @ApiActivarPersonalDoc()
  async activarPersonal(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EstadoSimpleResponseDto> {
    const anterior = instantaneaAuditable(await this.personalRepo.buscarPorId(id));
    const personal = await this.activarPersonalUseCase.execute(id, (nuevo, trx) =>
      this.auditar(usuario, 'ACTIVAR_PERSONAL', 'personal', anterior, nuevo, trx),
    );
    return { id: personal.id, estado: personal.getEstado() };
  }

  @Patch('personal/:id/clave')
  @Roles('ADMINISTRADOR')
  @ApiAsignarClavePersonalDoc()
  async asignarClavePersonal(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: AsignarClavePersonalDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<{ id: string; usuario: string | null; mensaje: string }> {
    const actor = this.resolverActor(usuario);
    await this.asignarClavePersonalUseCase.execute({
      personalId: id,
      clave: dto.clave,
      actorId: actor.actorId,
      actorUsuario: actor.actorUsuario,
      actorRol: actor.actorRol,
    });
    const personal = await this.personalRepo.buscarPorId(id);
    return {
      id,
      usuario: personal?.usuario ?? null,
      mensaje: 'Clave actualizada correctamente',
    };
  }


  // ==========================================
  // STORAGE S3 (MINIO)
  // ==========================================

  @Post('storage/upload-url')
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiGenerarUploadUrlDoc()
  async generarUploadUrl(
    @Body() dto: GenerarUploadUrlDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<UploadUrlResponseDto> {
    // El técnico solo sube fotos y firmas de inspecciones abiertas donde participa; la clave libre es del administrador.
    await this.autorizarEvidencia.paraSubir(dto.key, usuario);
    if (dto.key.startsWith(PREFIJO_RESOLUCION_SANITARIA_PDF) &&
        (!esClaveResolucionSanitaria(dto.key) || dto.contentType !== 'application/pdf')) {
      throw new BadRequestException('La resolución sanitaria debe ser un archivo PDF');
    }
    const uploadUrl = await this.storageService.generarPresignedUploadUrl(
      dto.key,
      dto.contentType,
    );
    return {
      key: dto.key,
      uploadUrl,
      bucket: this.storageService.getBucketName(),
      expiresInSeconds: 900,
    };
  }

  @Post('storage/evidencias/confirmar')
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiConfirmarEvidenciaDoc()
  async confirmarEvidenciaSubida(
    @Body() dto: ConfirmarEvidenciaDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<EvidenciaConfirmadaResponseDto> {
    // GAF-39: el servidor comprueba en el almacenamiento que el archivo llegó; confirmar dos veces es inofensivo.
    return this.confirmarEvidencia.ejecutar(dto.key, usuario);
  }

  @Post('storage/download-url')
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiGenerarDownloadUrlDoc()
  async generarDownloadUrl(
    @Body() dto: GenerarDownloadUrlDto,
    @UsuarioActual() usuario?: TokenPayload,
  ): Promise<DownloadUrlResponseDto> {
    // El técnico solo lee fotos y firmas de inspecciones donde participa (nunca documentos ni fichas).
    await this.autorizarEvidencia.paraDescargar(dto.key, usuario);
    const downloadUrl = await this.storageService.generarPresignedDownloadUrl(
      dto.key,
    );
    return {
      key: dto.key,
      downloadUrl,
      expiresInSeconds: 3600,
    };
  }

  // ==========================================
  // CATALOGOS DE TEXTO (§7.7)
  // ==========================================

  @Get('catalogos-texto')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiListarCatalogosTextoDoc()
  async listarCatalogosTexto(@UsuarioActual() usuario: TokenPayload): Promise<CatalogoTextoResponseDto[]> {
    const catalogos = await this.listarCatalogosTextoUseCase.execute(usuario.cargo);
    return catalogos.map((c) => ({
      id: c.id,
      titulo: c.titulo,
      items: c.items,
      soloAdministrador: c.soloAdministrador,
    }));
  }

  @Get('catalogos-texto/:id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR')
  @ApiObtenerCatalogoTextoDoc()
  async obtenerCatalogoTexto(
    @Param('id') id: string,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<CatalogoTextoResponseDto> {
    const catalogo = await this.obtenerCatalogoTextoUseCase.execute(id, usuario.cargo);
    return {
      id: catalogo.id,
      titulo: catalogo.titulo,
      items: catalogo.items,
      soloAdministrador: catalogo.soloAdministrador,
    };
  }

  @Put('catalogos-texto/:id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiActualizarCatalogoTextoDoc()
  async actualizarCatalogoTexto(
    @Param('id') id: string,
    @Body() dto: ActualizarCatalogoTextoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<CatalogoTextoResponseDto> {
    const actor = this.resolverActor(usuario);
    const catalogo = await this.actualizarCatalogoTextoUseCase.execute({
      id,
      items: dto.items,
      actorId: actor.actorId,
      actorUsuario: actor.actorUsuario,
      actorRol: actor.actorRol,
    });
    return {
      id: catalogo.id,
      titulo: catalogo.titulo,
      items: catalogo.items,
      soloAdministrador: catalogo.soloAdministrador,
    };
  }

  @Post('catalogos-texto/:id/items')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiAgregarItemCatalogoTextoDoc()
  async agregarItemCatalogoTexto(
    @Param('id') id: string,
    @Body() dto: AgregarItemCatalogoTextoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<CatalogoTextoResponseDto> {
    const actor = this.resolverActor(usuario);
    const catalogo = await this.agregarItemCatalogoTextoUseCase.execute({
      id,
      item: dto.item,
      actorId: actor.actorId,
      actorUsuario: actor.actorUsuario,
      actorRol: actor.actorRol,
    });
    return {
      id: catalogo.id,
      titulo: catalogo.titulo,
      items: catalogo.items,
      soloAdministrador: catalogo.soloAdministrador,
    };
  }

  // ==========================================
  // CONFIGURACION GLOBAL DEL SISTEMA (C7)
  // ==========================================

  @Get('configuracion')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiObtenerConfiguracionDoc()
  async obtenerConfiguracion(): Promise<ConfiguracionSistemaResponseDto> {
    const config = await this.obtenerConfiguracionUseCase.execute();
    return {
      id: config.id,
      director:
        config.directorNombre && config.directorCip
          ? {
              nombre: config.directorNombre,
              cip: config.directorCip,
              firma: config.directorFirma,
            }
          : null,
      resolucionSanitaria: config.resolucionSanitaria,
      parametros: config.parametros ?? {},
      actualizadoPor: config.actualizadoPor,
      updatedAt: config.updatedAt ? new Date(config.updatedAt).toISOString() : undefined,
    };
  }

  @Patch('configuracion')
  @Roles('ADMINISTRADOR')
  @ApiActualizarConfiguracionDoc()
  async actualizarConfiguracion(
    @Body() dto: ActualizarConfiguracionDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<ConfiguracionSistemaResponseDto> {
    const actor = this.resolverActor(usuario);
    const clave = dto.parametros?.empresa?.resolucionSanitariaKey;
    if (clave) {
      const firmaPdf = Buffer.from('%PDF-');
      const archivo = await this.storageService.leerInicio(clave, firmaPdf.length);
      if (!archivo) throw new BadRequestException('Suba el PDF de la resolución sanitaria antes de guardar');
      if (archivo.tamanoBytes > TAMANO_MAXIMO_PDF_MANTENIMIENTO) {
        throw new BadRequestException('El PDF de la resolución sanitaria no puede superar 10 MB');
      }
      if (!firmaPdf.equals(archivo.inicio)) {
        throw new BadRequestException('La resolución sanitaria debe ser un archivo PDF');
      }
    }
    const config = await this.actualizarConfiguracionUseCase.execute({
      director: dto.director,
      resolucionSanitaria: dto.resolucionSanitaria,
      parametros: dto.parametros,
      actorId: actor.actorId,
      actorUsuario: actor.actorUsuario,
      actorRol: actor.actorRol,
    });
    return {
      id: config.id,
      director:
        config.directorNombre && config.directorCip
          ? {
              nombre: config.directorNombre,
              cip: config.directorCip,
              firma: config.directorFirma,
            }
          : null,
      resolucionSanitaria: config.resolucionSanitaria,
      parametros: config.parametros ?? {},
      actualizadoPor: config.actualizadoPor,
      updatedAt: config.updatedAt ? new Date(config.updatedAt).toISOString() : undefined,
    };
  }

  // ==========================================
  // BITÁCORA INMUTABLE DE AUDITORÍA (C6)
  // ==========================================

  @Get('auditoria')
  @Roles('ADMINISTRADOR')
  @ApiConsultarAuditoriaDoc()
  async consultarAuditoria(
    @Query() query: ConsultaAuditoriaDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<AuditoriaPaginadaResponseDto> {
    const resultado = await this.consultarAuditoriaUseCase.execute({
      filtros: query,
      actorRol: usuario.cargo,
    });
    return {
      total: resultado.total,
      limit: query.limit ?? 20,
      offset: query.offset ?? 0,
      items: resultado.items,
    };
  }

  // ==========================================
  // HELPER DE ACTOR
  // ==========================================

  /**
   * GAF-75: deja en la auditoría el alta o el cambio de un registro de Mantenimiento, con el valor anterior (copiado antes
   * de ejecutar el caso de uso) y el nuevo. El desbloqueo se audita antes de confirmar su transacción.
   */
  private async auditar(
    usuario: TokenPayload | undefined,
    accion: string,
    entidad: string,
    anterior: Record<string, unknown> | null,
    nuevo: { id: string },
    trx?: Transaction<GaferDatabase>,
  ): Promise<void> {
    if (!this.auditoria) {
      if (trx) throw new InternalServerErrorException('No se pudo registrar el desbloqueo en auditoría');
      return;
    }
    const evento = {
      actorId: usuario?.id ?? null,
      actorUsuario: usuario?.usuario ?? 'DESCONOCIDO',
      actorRol: usuario?.cargo ?? 'DESCONOCIDO',
      modulo: 'MANTENIMIENTO',
      accion,
      entidad,
      entidadId: nuevo.id,
      payloadAnterior: anterior,
      payloadNuevo: instantaneaAuditable(nuevo),
    };
    if (trx) {
      await this.auditoria.registrarEvento({ ...evento, detalles: { intentosLoginReiniciados: true } }, trx);
    } else {
      await this.auditoria.registrarEvento(evento);
    }
  }

  /** El actor sale siempre de la sesión validada por AuthGuard; ningún encabezado puede suplantarlo. */
  private resolverActor(usuario: TokenPayload): { actorId: string; actorUsuario: string; actorRol: string } {
    return { actorId: usuario.id, actorUsuario: usuario.usuario, actorRol: usuario.cargo };
  }
}
