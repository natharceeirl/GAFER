import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CampoPersonalizado, CampoPersonalizadoActualizacion, CampoPersonalizadoRegistro } from '@gafer/contracts';
import {
  CAMPO_PERSONALIZADO_REPOSITORY,
  CampoPersonalizadoRepository,
} from '../domain/ports/campo-personalizado.repository';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';

interface Actor {
  actorId?: string | null;
  actorUsuario: string;
  actorRol: string;
}

/** Spec §4: "El Administrador puede crear campos requeridos en cada bloque". */
function exigirAdministrador(actor: Actor): void {
  if (actor.actorRol !== 'ADMINISTRADOR') {
    throw new ForbiddenException('Solo el Administrador define los campos del formulario');
  }
}

function exigirOpcionesDeLista(campo: CampoPersonalizado): void {
  if (campo.tipo === 'LISTA' && campo.opciones.length === 0) {
    throw new BadRequestException('Una lista necesita al menos una opción');
  }
}

@Injectable()
export class ListarCamposPersonalizadosUseCase {
  constructor(@Inject(CAMPO_PERSONALIZADO_REPOSITORY) private readonly repository: CampoPersonalizadoRepository) {}

  async execute(opciones: { soloActivos: boolean }): Promise<CampoPersonalizado[]> {
    const campos = await this.repository.listar();
    return (opciones.soloActivos ? campos.filter((c) => c.activo) : campos).sort(
      (a, b) => a.bloque.localeCompare(b.bloque) || a.orden - b.orden || a.etiqueta.localeCompare(b.etiqueta),
    );
  }
}

@Injectable()
export class RegistrarCampoPersonalizadoUseCase {
  constructor(
    @Inject(CAMPO_PERSONALIZADO_REPOSITORY) private readonly repository: CampoPersonalizadoRepository,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  async execute(command: Actor & { datos: CampoPersonalizadoRegistro }): Promise<CampoPersonalizado> {
    exigirAdministrador(command);
    const campo: CampoPersonalizado = {
      id: randomUUID(),
      ...command.datos,
      etiqueta: command.datos.etiqueta.trim(),
      opciones: command.datos.tipo === 'LISTA' ? command.datos.opciones : [],
      activo: true,
    };
    exigirOpcionesDeLista(campo);
    await this.repository.guardar(campo);
    await this.auditoriaService.registrarEvento({
      actorId: command.actorId ?? null,
      actorUsuario: command.actorUsuario,
      actorRol: command.actorRol,
      modulo: 'MANTENIMIENTO',
      accion: 'CREAR_CAMPO_PERSONALIZADO',
      entidad: 'campo_personalizado',
      entidadId: campo.id,
      payloadAnterior: null,
      payloadNuevo: campo,
    });
    return campo;
  }
}

/**
 * Editar o desactivar una definición solo cambia lo que se pide desde ahora: cada inspección guardó la etiqueta y el
 * valor del campo tal como estaban al registrarse (§13).
 */
@Injectable()
export class ActualizarCampoPersonalizadoUseCase {
  constructor(
    @Inject(CAMPO_PERSONALIZADO_REPOSITORY) private readonly repository: CampoPersonalizadoRepository,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  async execute(command: Actor & { id: string; cambios: CampoPersonalizadoActualizacion }): Promise<CampoPersonalizado> {
    exigirAdministrador(command);
    const actual = await this.repository.buscarPorId(command.id);
    if (!actual) throw new NotFoundException(`Campo del formulario '${command.id}' no encontrado`);
    const definidos = Object.fromEntries(Object.entries(command.cambios).filter(([, v]) => v !== undefined));
    const nuevo: CampoPersonalizado = { ...actual, ...definidos };
    nuevo.etiqueta = nuevo.etiqueta.trim();
    if (nuevo.tipo !== 'LISTA') nuevo.opciones = [];
    exigirOpcionesDeLista(nuevo);
    await this.repository.guardar(nuevo);
    await this.auditoriaService.registrarEvento({
      actorId: command.actorId ?? null,
      actorUsuario: command.actorUsuario,
      actorRol: command.actorRol,
      modulo: 'MANTENIMIENTO',
      accion: 'ACTUALIZAR_CAMPO_PERSONALIZADO',
      entidad: 'campo_personalizado',
      entidadId: nuevo.id,
      payloadAnterior: actual,
      payloadNuevo: nuevo,
    });
    return nuevo;
  }
}
