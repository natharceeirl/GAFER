import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PROYECTO_REPOSITORY, ProyectoRepository } from '../domain/ports/proyecto.repository';
import { Moneda, Proyecto } from '../domain/proyecto';
import { actualizarConCamposMonto } from './actualizar-con-campos-monto';
import { CLIENTE_REPOSITORY, ClienteRepository } from '../domain/ports/cliente.repository';
import { exigirDniSegunCliente } from '../domain/persona-natural';

export interface ActualizarProyectoCommand {
  id: string;
  nombre?: string;
  direccionSede?: string;
  distrito?: string;
  provincia?: string;
  departamento?: string;
  contactoNombre?: string;
  contactoCargo?: string;
  contactoTelefono?: string;
  observaciones?: string | null;
  montoPresupuestado?: number | null;
  moneda?: Moneda | null;
  dniPersona?: string | null;
}

@Injectable()
export class ActualizarProyectoUseCase {
  constructor(
    @Inject(PROYECTO_REPOSITORY)
    private readonly proyectoRepository: ProyectoRepository,
    @Inject(CLIENTE_REPOSITORY)
    private readonly clienteRepository: ClienteRepository,
  ) {}

  async execute(command: ActualizarProyectoCommand): Promise<Proyecto> {
    const proyecto = await this.proyectoRepository.buscarPorId(command.id);
    if (!proyecto) {
      throw new NotFoundException(`Sede/Proyecto con ID ${command.id} no encontrado`);
    }

    if (command.nombre && command.nombre !== proyecto.nombre) {
      const duplicado = await this.proyectoRepository.buscarPorClienteYNombre(
        proyecto.clienteId,
        command.nombre,
      );
      if (duplicado && duplicado.id !== proyecto.id) {
        throw new ConflictException(
          `El cliente ya posee una sede registrada con el nombre: ${command.nombre}`,
        );
      }
    }

    if (command.dniPersona !== undefined) {
      const cliente = await this.clienteRepository.buscarPorId(proyecto.clienteId);
      if (cliente) exigirDniSegunCliente(cliente, command.dniPersona);
    }

    actualizarConCamposMonto(() => proyecto.actualizarDatos(command));
    await this.proyectoRepository.guardar(proyecto);
    return proyecto;
  }
}
