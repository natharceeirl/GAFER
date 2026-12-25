import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { VinculosCatalogo } from '@gafer/contracts';
import { CatalogoTexto, CatalogoTextoInvalidoError } from '../domain/catalogo-texto';
import { CATALOGO_TEXTO_REPOSITORY, CatalogoTextoRepository } from '../domain/ports/catalogo-texto.repository';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';

export interface ActualizarVinculosCatalogoTextoCommand {
  id: string;
  vinculos: VinculosCatalogo;
  actorId?: string | null;
  actorUsuario: string;
  actorRol: string;
}

/** Spec §7.7 — hallazgos por tipo de servicio y acciones correctivas vinculadas a servicios y hallazgos. */
@Injectable()
export class ActualizarVinculosCatalogoTextoUseCase {
  constructor(
    @Inject(CATALOGO_TEXTO_REPOSITORY) private readonly repository: CatalogoTextoRepository,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  async execute(command: ActualizarVinculosCatalogoTextoCommand): Promise<CatalogoTexto> {
    const catalogo = await this.repository.buscarPorId(command.id);
    if (!catalogo) throw new NotFoundException(`Catálogo de texto '${command.id}' no encontrado`);
    const anterior = catalogo.vinculos;
    try {
      catalogo.actualizarVinculos(command.vinculos);
    } catch (error) {
      if (error instanceof CatalogoTextoInvalidoError) throw new BadRequestException(error.message);
      throw error;
    }
    await this.repository.guardar(catalogo);
    await this.auditoriaService.registrarEvento({
      actorId: command.actorId ?? null,
      actorUsuario: command.actorUsuario,
      actorRol: command.actorRol,
      modulo: 'MANTENIMIENTO',
      accion: 'ACTUALIZAR_VINCULOS_CATALOGO_TEXTO',
      entidad: 'catalogo_texto',
      entidadId: catalogo.id,
      payloadAnterior: { vinculos: anterior },
      payloadNuevo: { vinculos: catalogo.vinculos },
    });
    return catalogo;
  }
}
