import { Inject, Injectable } from '@nestjs/common';
import {
  VISITA_PROGRAMACION_REPOSITORY,
  VisitaProgramacionRepository,
} from '../domain/ports/visita-programacion.repository';
import { exigirVisitaEditable } from '../domain/visita-programada';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { ActorVisita, aplicarReglas, ENTIDAD_AUDITORIA, exigirResultado, MODULO_AUDITORIA, visitaNoEncontrada } from './programacion-visitas.comun';

/**
 * GAF-72: cancela una visita que aún no tiene inspección ni registro de campo. La visita se elimina (no hay un estado
 * "cancelada" en el modelo y la app no debe verla); lo que tenía queda en la auditoría. No exige que el servicio admita
 * visitas: cancelar sirve justamente para limpiar la agenda de un servicio concluido o cancelado.
 */
@Injectable()
export class CancelarVisitaUseCase {
  constructor(
    @Inject(VISITA_PROGRAMACION_REPOSITORY) private readonly repo: VisitaProgramacionRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async ejecutar(comando: { id: string } & ActorVisita): Promise<void> {
    const actual = await this.repo.buscarPorId(comando.id);
    if (!actual) throw visitaNoEncontrada(comando.id);
    aplicarReglas(() => exigirVisitaEditable(actual));

    exigirResultado(comando.id, await this.repo.eliminarSiEditable(comando.id));

    await this.auditoria.registrarEvento({
      actorId: comando.actorId,
      actorUsuario: comando.actorUsuario,
      actorRol: comando.actorRol,
      modulo: MODULO_AUDITORIA,
      accion: 'CANCELAR_VISITA',
      entidad: ENTIDAD_AUDITORIA,
      entidadId: comando.id,
      payloadAnterior: {
        servicioId: actual.servicioId,
        proyectoId: actual.proyectoId,
        clienteId: actual.clienteId,
        fecha: actual.fecha,
        hora: actual.hora,
        tecnicoTitularId: actual.tecnicoTitularId,
        observaciones: actual.observaciones,
      },
      payloadNuevo: null,
    });
  }
}
