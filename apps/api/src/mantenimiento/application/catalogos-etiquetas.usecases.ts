import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CatalogoEtiquetas, CatalogoEtiquetasId, OpcionEtiquetada } from '@gafer/contracts';
import {
  CATALOGO_ETIQUETAS_REPOSITORY,
  CatalogoEtiquetasRepository,
} from '../domain/ports/catalogo-etiquetas.repository';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';

@Injectable()
export class ListarCatalogosEtiquetasUseCase {
  constructor(@Inject(CATALOGO_ETIQUETAS_REPOSITORY) private readonly repository: CatalogoEtiquetasRepository) {}

  execute(): Promise<CatalogoEtiquetas[]> {
    return this.repository.listar();
  }
}

export interface ActualizarCatalogoEtiquetasCommand {
  id: CatalogoEtiquetasId;
  opciones: OpcionEtiquetada[];
  actorId?: string | null;
  actorUsuario: string;
  actorRol: string;
}

/**
 * Cambia el texto (y el orden) de los códigos de un catálogo. Los códigos no se agregan ni se quitan: la base, las reglas
 * de negocio y las apps instaladas trabajan con ellos. Los documentos ya cerrados conservan la etiqueta congelada.
 */
@Injectable()
export class ActualizarCatalogoEtiquetasUseCase {
  constructor(
    @Inject(CATALOGO_ETIQUETAS_REPOSITORY) private readonly repository: CatalogoEtiquetasRepository,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  async execute(command: ActualizarCatalogoEtiquetasCommand): Promise<CatalogoEtiquetas> {
    const actual = (await this.repository.listar()).find((c) => c.id === command.id);
    if (!actual) throw new NotFoundException(`Catálogo de etiquetas '${command.id}' no encontrado`);
    const codigos = actual.opciones.map((o) => o.codigo).sort();
    const nuevos = command.opciones.map((o) => o.codigo);
    if (new Set(nuevos).size !== nuevos.length || JSON.stringify([...nuevos].sort()) !== JSON.stringify(codigos)) {
      throw new BadRequestException(
        `Las opciones deben ser exactamente los códigos del catálogo (${codigos.join(', ')}); solo se cambia su texto y su orden`,
      );
    }
    const nuevo: CatalogoEtiquetas = {
      ...actual,
      opciones: command.opciones.map((o) => ({ codigo: o.codigo, etiqueta: o.etiqueta.trim() })),
    };
    await this.repository.guardar(nuevo);
    await this.auditoriaService.registrarEvento({
      actorId: command.actorId ?? null,
      actorUsuario: command.actorUsuario,
      actorRol: command.actorRol,
      modulo: 'MANTENIMIENTO',
      accion: 'ACTUALIZAR_ETIQUETAS_CATALOGO',
      entidad: 'catalogo_etiquetas',
      entidadId: nuevo.id,
      payloadAnterior: { opciones: actual.opciones },
      payloadNuevo: { opciones: nuevo.opciones },
    });
    return nuevo;
  }
}
