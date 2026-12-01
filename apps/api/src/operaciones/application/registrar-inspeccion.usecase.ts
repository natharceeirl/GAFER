import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Inspeccion } from '../domain/inspeccion';
import {
  INSPECCION_REPOSITORY,
  InspeccionRepository,
} from '../domain/ports/inspeccion.repository';

export interface OpcionesRegistroInspeccion {
  /**
   * Técnico que abre la inspección (o se une al borrador ya abierto). Queda como participante desde el inicio para
   * que pueda consultarla, sincronizar y subir evidencias antes del cierre.
   */
  participante?: { id: string; nombre: string };
}

@Injectable()
export class RegistrarInspeccionUseCase {
  constructor(
    @Inject(INSPECCION_REPOSITORY) private readonly repo: InspeccionRepository,
  ) {}

  async ejecutar(servicioId: string, opciones: OpcionesRegistroInspeccion = {}): Promise<Inspeccion> {
    const existente = await this.repo.buscarAbiertaPorServicio(servicioId);
    if (existente && existente.getEstado() === 'BORRADOR') {
      return this.sumarParticipante(existente, opciones.participante);
    }

    try {
      const inspeccion = new Inspeccion(randomUUID(), servicioId);
      if (opciones.participante) inspeccion.agregarParticipante(opciones.participante);
      await this.repo.guardar(inspeccion);
      return inspeccion;
    } catch (error: any) {
      if (
        error?.code === '23505' ||
        error?.message?.includes('idx_inspecciones_servicio_borrador_unico')
      ) {
        const borrador = await this.repo.buscarAbiertaPorServicio(servicioId);
        if (borrador) {
          return this.sumarParticipante(borrador, opciones.participante);
        }
      }
      throw error;
    }
  }

  private async sumarParticipante(
    inspeccion: Inspeccion,
    participante: OpcionesRegistroInspeccion['participante'],
  ): Promise<Inspeccion> {
    if (participante && !inspeccion.participa(participante.id)) {
      await this.repo.agregarParticipante(inspeccion.id, participante);
      inspeccion.agregarParticipante(participante);
    }
    return inspeccion;
  }
}
