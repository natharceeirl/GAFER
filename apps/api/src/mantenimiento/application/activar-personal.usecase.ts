import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditarDesbloqueoPersonal, PERSONAL_REPOSITORY, PersonalRepository } from '../domain/ports/personal.repository';
import { Personal } from '../domain/personal';

@Injectable()
export class ActivarPersonalUseCase {
  constructor(
    @Inject(PERSONAL_REPOSITORY)
    private readonly personalRepository: PersonalRepository,
  ) {}

  async execute(id: string, auditarDesbloqueo: AuditarDesbloqueoPersonal): Promise<Personal> {
    const personal = await this.personalRepository.buscarPorId(id);
    if (!personal) {
      throw new NotFoundException(`Personal con ID ${id} no encontrado`);
    }

    personal.activar();
    await this.personalRepository.guardar(personal, auditarDesbloqueo);
    return personal;
  }
}
