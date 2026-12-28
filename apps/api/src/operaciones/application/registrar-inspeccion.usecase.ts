import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CODIGOS_RECHAZO_OPERACION } from '@gafer/contracts';
import { Inspeccion } from '../domain/inspeccion';
import { rechazoOperacion } from './rechazos-operacion';
import {
  INSPECCION_REPOSITORY,
  InspeccionRepository,
} from '../domain/ports/inspeccion.repository';

/** Código del 409 de una visita cuya inspección ya se cerró: la app lo distingue de otros conflictos. */
export const CODIGO_INSPECCION_CERRADA = CODIGOS_RECHAZO_OPERACION.INSPECCION_CERRADA;
/** Código del 409 cuando el servicio tiene abierta la inspección de una visita que el técnico no puede atender. */
export const CODIGO_INSPECCION_DE_OTRA_VISITA = CODIGOS_RECHAZO_OPERACION.INSPECCION_DE_OTRA_VISITA;

export interface OpcionesRegistroInspeccion {
  /**
   * Técnico que abre la inspección (o se une al borrador ya abierto). Queda como participante desde el inicio para
   * que pueda consultarla, sincronizar y subir evidencias antes del cierre. Solo se pasa para el Técnico Operador:
   * con él se aplica qué visitas puede atender (Administrador y Supervisor no tienen esa restricción).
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
      throw rechazoOperacion(
        400,
        CODIGOS_RECHAZO_OPERACION.VISITA_INEXISTENTE,
        `La visita ${opciones.visitaId} no existe o no pertenece al servicio ${servicioId}`,
      );
    }

    if (opciones.participante) await this.verificarAcceso(servicioId, opciones.participante.id, opciones.visitaId);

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
        // El borrador que ganó puede ser de una visita de otro técnico: se vuelve a verificar antes de sumarse.
        if (opciones.participante) await this.verificarAcceso(servicioId, opciones.participante.id, opciones.visitaId);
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
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          message: 'La inspección de esta visita ya está cerrada: no se abre otra',
          codigo: CODIGO_INSPECCION_CERRADA,
        });
      }
      return this.sumarParticipante(deVisita, participante);
    }

    const abierta = await this.repo.buscarAbiertaPorServicio(servicioId);
    if (!abierta) return null;
    if (abierta.visitaId) {
      throw rechazoOperacion(
        409,
        CODIGOS_RECHAZO_OPERACION.INSPECCION_DE_OTRA_VISITA,
        'El servicio tiene abierta la inspección de otra visita: ciérrela antes de atender esta visita',
      );
    }
    await this.repo.vincularVisita(abierta.id, visitaId);
    if (abierta.visitaId !== visitaId) abierta.vincularVisita(visitaId);
    return this.sumarParticipante(abierta, participante);
  }

  /**
   * GAF-104: un técnico abre o se suma solo a la inspección de una visita que le corresponde: es su titular, la visita
   * no tiene titular, es una atención en sede (cualquier técnico activo atiende una sede activa, decisión C12), o ya
   * participa en ella. Sin visita (atención en sede) el servicio debe estar activo, y si el borrador abierto del
   * servicio es de una visita de otro técnico no se suma (409, sin revelar la inspección ajena).
   */
  private async verificarAcceso(servicioId: string, tecnicoId: string, visitaId?: string): Promise<void> {
    if (visitaId) {
      const deVisita = await this.repo.buscarPorVisita(servicioId, visitaId);
      if (deVisita?.participa(tecnicoId)) return;
      if (!(await this.puedeAtenderVisita(visitaId, tecnicoId))) {
        throw rechazoOperacion(
          403,
          CODIGOS_RECHAZO_OPERACION.VISITA_DE_OTRO_TECNICO,
          'La visita está asignada a otro técnico: no puede abrir ni sumarse a su inspección',
        );
      }
      return;
    }

    const abierta = await this.repo.buscarAbiertaPorServicio(servicioId);
    if (abierta?.participa(tecnicoId)) return;
    if (abierta?.visitaId && !(await this.puedeAtenderVisita(abierta.visitaId, tecnicoId))) {
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        message: 'El servicio tiene abierta la inspección de una visita asignada a otro técnico: espere a que se cierre',
        codigo: CODIGO_INSPECCION_DE_OTRA_VISITA,
      });
    }
    if (!(await this.repo.servicioActivo(servicioId))) {
      throw rechazoOperacion(403, CODIGOS_RECHAZO_OPERACION.SERVICIO_INACTIVO, 'El servicio no está activo: no admite atenciones en sede');
    }
  }

  private async puedeAtenderVisita(visitaId: string, tecnicoId: string): Promise<boolean> {
    const asignacion = await this.repo.asignacionDeVisita(visitaId);
    if (!asignacion) return false;
    return (
      asignacion.titularId === null || asignacion.titularId === tecnicoId || asignacion.origen === 'ATENCION_EN_SEDE'
    );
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
