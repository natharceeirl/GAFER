import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  CatalogoConOpcionesPersonalizadasIdSchema,
  CodigoCatalogoMantenimientoSchema,
  ETIQUETAS_CODIFICADAS_DEFECTO,
  type CatalogoEtiquetasId,
  type OpcionEtiquetada,
} from '@gafer/contracts';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { leerCatalogosPersonalizados, type OpcionPersonalizada } from '../domain/catalogos-personalizados';
import { CONFIGURACION_REPOSITORY, type ConfiguracionCatalogosRepository } from '../domain/ports/configuracion.repository';

interface Actor {
  actorId?: string | null;
  actorUsuario: string;
  actorRol: string;
}

@Injectable()
export class CatalogosPersonalizadosUseCase {
  constructor(
    @Inject(CONFIGURACION_REPOSITORY) private readonly repository: ConfiguracionCatalogosRepository,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  async listar() {
    const config = await this.repository.obtener();
    return leerCatalogosPersonalizados(config.parametros);
  }

  async agregar(id: CatalogoEtiquetasId, datos: OpcionEtiquetada, actor: Actor): Promise<OpcionPersonalizada> {
    this.exigirAdministrador(actor);
    if (!CatalogoConOpcionesPersonalizadasIdSchema.safeParse(id).success) {
      throw new BadRequestException('La app usa una lista fija de tipos de cebo: solo se puede cambiar el texto de cada uno.');
    }
    const codigo = datos.codigo.trim().toUpperCase();
    // La misma regla con que insumos y equipos aceptan el código. Las opciones ya guardadas no se vuelven a validar.
    if (!CodigoCatalogoMantenimientoSchema.safeParse(codigo).success) {
      throw new BadRequestException('Use de 2 a 40 letras sin tilde, números o guiones bajos en el código.');
    }
    const nuevo = { codigo, etiqueta: datos.etiqueta.trim(), activo: true };
    const reservados = ETIQUETAS_CODIFICADAS_DEFECTO[id].opciones;
    await this.repository.actualizarCatalogosPersonalizados((catalogos) => {
      const existentes = catalogos[id] ?? [];
      if ([...reservados, ...existentes].some((opcion) => opcion.codigo === codigo)) {
        throw new ConflictException('Ya existe una opción con ese código en este catálogo.');
      }
      catalogos[id] = [...existentes, nuevo];
    });
    await this.auditar(id, actor, 'AGREGAR_OPCION_PERSONALIZADA', nuevo);
    return nuevo;
  }

  async editar(
    id: CatalogoEtiquetasId,
    codigo: string,
    cambios: { etiqueta?: string; activo?: boolean },
    actor: Actor,
  ): Promise<OpcionPersonalizada> {
    this.exigirAdministrador(actor);
    const { anterior, nuevo } = await this.repository.actualizarCatalogosPersonalizados((catalogos) => {
      const existentes = catalogos[id] ?? [];
      const anterior = existentes.find((opcion) => opcion.codigo === codigo);
      if (!anterior) throw new NotFoundException(`Opción personalizada '${codigo}' no encontrada en el catálogo`);
      const nuevo = {
        ...anterior,
        etiqueta: cambios.etiqueta?.trim() ?? anterior.etiqueta,
        activo: cambios.activo ?? anterior.activo,
      };
      catalogos[id] = existentes.map((opcion) => (opcion.codigo === codigo ? nuevo : opcion));
      return { anterior, nuevo };
    });
    await this.auditar(id, actor, 'ACTUALIZAR_OPCION_PERSONALIZADA', nuevo, anterior);
    return nuevo;
  }

  private exigirAdministrador(actor: Actor): void {
    if (actor.actorRol !== 'ADMINISTRADOR') {
      throw new ForbiddenException('Solo ADMINISTRADOR puede gestionar las opciones personalizadas');
    }
  }

  private async auditar(
    id: CatalogoEtiquetasId,
    actor: Actor,
    accion: string,
    nuevo: OpcionPersonalizada,
    anterior?: OpcionPersonalizada,
  ): Promise<void> {
    await this.auditoriaService.registrarEvento({
      ...actor,
      actorId: actor.actorId ?? null,
      modulo: 'MANTENIMIENTO',
      accion,
      entidad: 'catalogo_personalizado',
      entidadId: `${id}/${nuevo.codigo}`,
      payloadAnterior: anterior ? { ...anterior } : null,
      payloadNuevo: { ...nuevo },
    });
  }
}
