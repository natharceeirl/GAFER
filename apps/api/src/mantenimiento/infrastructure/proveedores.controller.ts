import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ProveedorActualizacionSchema, ProveedorRegistroSchema, type Proveedor } from '@gafer/contracts';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { createZodDtoDocumentado } from '../../shared/infrastructure/dto/zod-dto-documentado';
import { ProveedoresUseCase } from '../application/proveedores.usecase';

export class CrearProveedorDto extends createZodDtoDocumentado(ProveedorRegistroSchema, {
  razonSocial: 'Distribuidora Demo S.A.C.',
  ruc: '20508565446',
  contactoNombre: 'Carlos Ramos',
  contactoTelefono: '958123456',
  contactoCorreo: 'ventas@demo.pe',
}) {}

export class ActualizarProveedorDto extends createZodDtoDocumentado(ProveedorActualizacionSchema, {
  razonSocial: 'Distribuidora Demo S.A.C.',
  estado: 'INACTIVO',
}) {}

const actorDe = (usuario: TokenPayload) => ({ actorId: usuario.id, actorUsuario: usuario.usuario, actorRol: usuario.cargo });

/** Proveedores de insumos: los administra quien registra las entradas de inventario (Administrador). */
@ApiTags('Mantenimiento')
@ApiBearerAuth()
@Controller('mantenimiento/proveedores')
export class ProveedoresController {
  constructor(private readonly proveedores: ProveedoresUseCase) {}

  @Get()
  // Los mismos lectores que el catálogo de insumos.
  @Roles('ADMINISTRADOR', 'TECNICO_OPERADOR')
  @ApiOperation({ summary: 'Listar proveedores activos e inactivos, por razón social' })
  async listar(): Promise<{ items: Proveedor[] }> {
    return { items: await this.proveedores.listar() };
  }

  @Post()
  @Roles('ADMINISTRADOR')
  @ApiOperation({ summary: 'Registrar un proveedor' })
  @ApiResponse({ status: 409, description: 'Ya existe un proveedor con esa razón social (sin distinguir mayúsculas ni espacios)' })
  crear(@Body() dto: CrearProveedorDto, @UsuarioActual() usuario: TokenPayload): Promise<Proveedor> {
    return this.proveedores.registrar(dto, actorDe(usuario));
  }

  @Patch(':id')
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Corregir, activar o desactivar un proveedor',
    description: 'Los movimientos de inventario conservan el nombre con que se registraron.',
  })
  @ApiResponse({ status: 404, description: 'Proveedor no encontrado' })
  @ApiResponse({ status: 409, description: 'Ya existe otro proveedor con esa razón social' })
  actualizar(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ActualizarProveedorDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<Proveedor> {
    return this.proveedores.actualizar(id, dto, actorDe(usuario));
  }
}
