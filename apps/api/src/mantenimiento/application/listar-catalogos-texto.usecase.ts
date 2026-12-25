import { Inject, Injectable } from '@nestjs/common';
import { esCatalogoTextoLegado } from '@gafer/contracts';
import { CatalogoTexto } from '../domain/catalogo-texto';
import {
  CATALOGO_TEXTO_REPOSITORY,
  CatalogoTextoRepository,
} from '../domain/ports/catalogo-texto.repository';

@Injectable()
export class ListarCatalogosTextoUseCase {
  constructor(
    @Inject(CATALOGO_TEXTO_REPOSITORY)
    private readonly repository: CatalogoTextoRepository,
  ) {}

  /**
   * Sin `todos`, solo los seis catálogos que conoce una app instalada antes de los catálogos del formulario: esas apps
   * rechazan la lista completa si trae un identificador que no conocen (y se quedarían sin catálogos).
   */
  async execute(rol?: string, opciones: { todos?: boolean } = {}): Promise<CatalogoTexto[]> {
    const catalogos = (await this.repository.listar()).filter((c) => opciones.todos || esCatalogoTextoLegado(c.id));
    if (rol !== 'ADMINISTRADOR') {
      return catalogos.filter((c) => !c.soloAdministrador);
    }
    return catalogos;
  }
}
