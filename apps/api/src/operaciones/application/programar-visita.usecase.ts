import { Inject, Injectable } from '@nestjs/common';
import { VisitaProgramacion, VisitaRegistro } from '@gafer/contracts';
import {
  VISITA_PROGRAMACION_REPOSITORY,
  VisitaProgramacionRepository,
} from '../domain/ports/visita-programacion.repository';
import { exigirFechaProgramable } from '../domain/visita-programada';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import { ActorVisita, aplicarReglas, ENTIDAD_AUDITORIA, exigirServicio, exigirTitular, MODULO_AUDITORIA } from './programacion-visitas.comun';

/** GAF-72: programa una visita de un servicio contratado; el cliente y la sede salen del servicio. */
@Injectable()
export class ProgramarVisitaUseCase {
  constructor(
    @Inject(VISITA_PROGRAMACION_REPOSITORY) private readonly repo: VisitaProgramacionRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async ejecutar(comando: VisitaRegistro & ActorVisita, hoyLima: string = fechaHoyLima()): Promise<VisitaProgramacion> {
    aplicarReglas(() => exigirFechaProgramable(comando.fecha, hoyLima));
    const servicio = await exigirServicio(this.repo, comando.servicioId);
    await exigirTitular(this.repo, comando.tecnicoTitularId);

    const nueva = {
      servicioId: servicio.servicioId,
      proyectoId: servicio.proyectoId,
      clienteId: servicio.clienteId,
      fecha: comando.fecha,
      hora: comando.hora,
      tecnicoTitularId: comando.tecnicoTitularId ?? null,
      observaciones: comando.observaciones ?? '',
    };
    const creada = await this.repo.crear(nueva);

    await this.auditoria.registrarEvento({
      actorId: comando.actorId,
      actorUsuario: comando.actorUsuario,
      actorRol: comando.actorRol,
      modulo: MODULO_AUDITORIA,
      accion: 'PROGRAMAR_VISITA',
      entidad: ENTIDAD_AUDITORIA,
      entidadId: creada.id,
      payloadAnterior: null,
      payloadNuevo: {
        servicioId: nueva.servicioId,
        fecha: nueva.fecha,
        hora: nueva.hora,
        tecnicoTitularId: nueva.tecnicoTitularId,
        observaciones: nueva.observaciones,
      },
    });
    return creada;
  }
}
