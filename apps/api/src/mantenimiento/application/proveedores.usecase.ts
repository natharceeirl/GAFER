import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Proveedor, ProveedorActualizacion, ProveedorRegistro } from '@gafer/contracts';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { PROVEEDOR_REPOSITORY, type ProveedorRepository } from '../domain/ports/proveedor.repository';

interface Actor {
  actorId?: string | null;
  actorUsuario: string;
  actorRol: string;
}

/** Catálogo de proveedores de insumos. No se borran: se desactivan y dejan de ofrecerse en las entradas nuevas. */
@Injectable()
export class ProveedoresUseCase {
  constructor(
    @Inject(PROVEEDOR_REPOSITORY) private readonly repository: ProveedorRepository,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  listar(): Promise<Proveedor[]> {
    return this.repository.listar();
  }

  async registrar(datos: ProveedorRegistro, actor: Actor): Promise<Proveedor> {
    await this.exigirRazonSocialLibre(datos.razonSocial);
    const nuevo = await this.repository.crear(datos);
    await this.auditar('CREAR_PROVEEDOR', actor, nuevo, null);
    return nuevo;
  }

  async actualizar(id: string, cambios: ProveedorActualizacion, actor: Actor): Promise<Proveedor> {
    const anterior = await this.repository.buscarPorId(id);
    if (!anterior) throw new NotFoundException('No se encontró el proveedor.');
    if (cambios.razonSocial !== undefined) await this.exigirRazonSocialLibre(cambios.razonSocial, id);

    const nuevo = await this.repository.actualizar({ ...anterior, ...cambios }, anterior.razonSocial);
    const accion =
      nuevo.estado === anterior.estado ? 'ACTUALIZAR_PROVEEDOR' : nuevo.estado === 'ACTIVO' ? 'ACTIVAR_PROVEEDOR' : 'DESACTIVAR_PROVEEDOR';
    await this.auditar(accion, actor, nuevo, anterior);
    return nuevo;
  }

  private async exigirRazonSocialLibre(razonSocial: string, idPropio?: string): Promise<void> {
    const existente = await this.repository.buscarPorRazonSocial(razonSocial);
    if (!existente || existente.id === idPropio) return;
    throw new ConflictException(
      existente.estado === 'ACTIVO'
        ? 'Ya existe un proveedor con esa razón social.'
        : 'Ya existe un proveedor con esa razón social, pero está inactivo. Actívelo en Mantenimiento › Proveedores.',
    );
  }

  private async auditar(accion: string, actor: Actor, nuevo: Proveedor, anterior: Proveedor | null): Promise<void> {
    await this.auditoriaService.registrarEvento({
      ...actor,
      actorId: actor.actorId ?? null,
      modulo: 'MANTENIMIENTO',
      accion,
      entidad: 'proveedor',
      entidadId: nuevo.id,
      payloadAnterior: anterior ? { ...anterior } : null,
      payloadNuevo: { ...nuevo },
    });
  }
}
