import { randomUUID } from 'crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CrearPlano } from '@gafer/contracts';
import { LIMITES_MAPA } from '../domain/mapa';
import { MAPA_REPOSITORY, MapaRepository, PlanoMapa } from '../domain/ports/mapa.repository';
import { ActorMapa, ConflictoMapaError, LimiteMapaExcedidoError, verificarPermisoDePlano } from '../domain/registro-visita';

export interface ResultadoCrearPlano {
  plano: PlanoMapa;
  creado: boolean;
}

@Injectable()
export class CrearPlanoUseCase {
  constructor(@Inject(MAPA_REPOSITORY) private readonly repo: MapaRepository) {}

  async ejecutar(proyectoId: string, datos: CrearPlano, actor?: ActorMapa): Promise<PlanoMapa> {
    const { plano } = await this.ejecutarConEstado(proyectoId, datos, actor);
    return plano;
  }

  async ejecutarConEstado(proyectoId: string, datos: CrearPlano, actor?: ActorMapa): Promise<ResultadoCrearPlano> {
    if (!(await this.repo.proyectoExiste(proyectoId))) {
      throw new NotFoundException(`Proyecto ${proyectoId} no encontrado`);
    }
    if (actor?.cargo === 'TECNICO_OPERADOR') {
      verificarPermisoDePlano(actor, await this.repo.tieneVisitaActivaComoTitular(proyectoId, actor.id));
    }

    if (datos.id) {
      const existente = await this.repo.buscarPlano(datos.id);
      if (existente) return this.resolverExistente(existente, proyectoId, datos.nombre);
    }

    if ((await this.repo.contarPlanos(proyectoId)) >= LIMITES_MAPA.planosPorProyecto) {
      throw new LimiteMapaExcedidoError(`Un proyecto admite hasta ${LIMITES_MAPA.planosPorProyecto} planos`);
    }
    // La base vuelve a exigir el límite al insertar, así que dos altas simultáneas tampoco lo superan.
    const plano: PlanoMapa = {
      id: datos.id ?? randomUUID(),
      proyectoId,
      nombre: datos.nombre,
      puntos: datos.puntos,
      cerrado: datos.cerrado,
    };
    try {
      await this.repo.crearPlano(plano);
    } catch (error) {
      if (datos.id && error instanceof ConflictoMapaError) {
        const concurrente = await this.repo.buscarPlano(datos.id);
        if (concurrente) return this.resolverExistente(concurrente, proyectoId, datos.nombre);
      }
      throw error;
    }
    return { plano, creado: true };
  }

  private resolverExistente(existente: PlanoMapa, proyectoId: string, nombre: string): ResultadoCrearPlano {
    if (existente.proyectoId !== proyectoId) {
      throw new ConflictoMapaError('Ya existe un plano con ese identificador en otro proyecto');
    }
    if (existente.nombre !== nombre) {
      throw new ConflictoMapaError('Ya existe un plano con ese identificador y otro nombre');
    }
    return { plano: existente, creado: false };
  }
}
