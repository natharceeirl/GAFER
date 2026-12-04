import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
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
  /** Visita programada que se atiende. Debe ser del mismo servicio; vincula la inspección a esa visita. */
  visitaId?: string;
}

@Injectable()
export class RegistrarInspeccionUseCase {
  constructor(
    @Inject(INSPECCION_REPOSITORY) private readonly repo: InspeccionRepository,
  ) {}

  async ejecutar(servicioId: string, opciones: OpcionesRegistroInspeccion = {}): Promise<Inspeccion> {
    if (opciones.visitaId && !(await this.repo.visitaEsDelServicio(opciones.visitaId, servicioId))) {
      throw new BadRequestException(`La visita ${opciones.visitaId} no existe o no pertenece al servicio ${servicioId}`);
    }

    const existente = await this.inspeccionExistente(servicioId, opciones);
    if (existente) return existente;

    try {
      const inspeccion = new Inspeccion(randomUUID(), servicioId);
      if (opciones.visitaId) inspeccion.vincularVisita(opciones.visitaId);
      if (opciones.participante) inspeccion.agregarParticipante(opciones.participante);
      await this.repo.guardar(inspeccion);
      return inspeccion;
    } catch (error: any) {
      // Otro dispositivo abrió el borrador del servicio al mismo tiempo: se usa ese.
      if (
        error?.code === '23505' ||
        error?.message?.includes('idx_inspecciones_servicio_borrador_unico')
      ) {
        const borrador = await this.inspeccionExistente(servicioId, opciones);
        if (borrador) return borrador;
      }
      throw error;
    }
  }

  /**
   * Inspección que ya atiende el pedido, o `null` si hay que abrir una nueva.
   * - Con visita: la inspección de esa visita (si ya se cerró, 409; si se devolvió al técnico, se retoma); si no
   *   tiene, el borrador abierto del servicio sin visita se vincula a ella; un borrador de otra visita impide abrir esta (409: un borrador por servicio).
   * - Sin visita: el borrador abierto del servicio.
   */
  private async inspeccionExistente(
    servicioId: string,
    opciones: OpcionesRegistroInspeccion,
  ): Promise<Inspeccion | null> {
    const { visitaId, participante } = opciones;
    if (!visitaId) {
      const abierta = await this.repo.buscarAbiertaPorServicio(servicioId);
      return abierta ? this.sumarParticipante(abierta, participante) : null;
    }

    const deVisita = await this.repo.buscarPorVisita(servicioId, visitaId);
    if (deVisita) {
      // Un borrador, o la inspección devuelta al técnico para corregir (OBSERVADO, GAF-48), se retoma.
      if (!deVisita.esEditable()) {
        throw new ConflictException('La inspección de esta visita ya está cerrada: no se abre otra');
      }
      return this.sumarParticipante(deVisita, participante);
    }

    const abierta = await this.repo.buscarAbiertaPorServicio(servicioId);
    if (!abierta) return null;
    if (abierta.visitaId) {
      throw new ConflictException(
        'El servicio tiene abierta la inspección de otra visita: ciérrela antes de atender esta visita',
      );
    }
    await this.repo.vincularVisita(abierta.id, visitaId);
    if (abierta.visitaId !== visitaId) abierta.vincularVisita(visitaId);
    return this.sumarParticipante(abierta, participante);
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
