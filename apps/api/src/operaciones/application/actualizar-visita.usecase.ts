import { Inject, Injectable } from '@nestjs/common';
import { VisitaActualizacion, VisitaProgramacion } from '@gafer/contracts';
import {
  CambiosVisita,
  VISITA_PROGRAMACION_REPOSITORY,
  VisitaProgramacionRepository,
} from '../domain/ports/visita-programacion.repository';
import { exigirFechaProgramable, exigirVisitaEditable } from '../domain/visita-programada';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import {
  ActorVisita,
  aplicarReglas,
  ENTIDAD_AUDITORIA,
  exigirResultado,
  exigirServicio,
  exigirTitular,
  MODULO_AUDITORIA,
  visitaNoEncontrada,
} from './programacion-visitas.comun';

const CAMPOS: Array<keyof CambiosVisita> = ['fecha', 'hora', 'tecnicoTitularId', 'observaciones'];

/**
 * GAF-72: reprograma (fecha u hora), asigna o quita el titular, o cambia las observaciones de una visita que aún no
 * tiene inspección. El servicio no cambia: la visita sigue siendo del mismo servicio, como exige la inspección que
 * se le vincule después.
 */
@Injectable()
export class ActualizarVisitaUseCase {
  constructor(
    @Inject(VISITA_PROGRAMACION_REPOSITORY) private readonly repo: VisitaProgramacionRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async ejecutar(
    comando: { id: string; cambios: VisitaActualizacion } & ActorVisita,
    hoyLima: string = fechaHoyLima(),
  ): Promise<VisitaProgramacion> {
    const actual = await this.repo.buscarPorId(comando.id);
    if (!actual) throw visitaNoEncontrada(comando.id);
    aplicarReglas(() => exigirVisitaEditable(actual));

    const cambios: CambiosVisita = {};
    for (const campo of CAMPOS) {
      if (comando.cambios[campo] !== undefined) (cambios as Record<string, unknown>)[campo] = comando.cambios[campo];
    }
    // Una visita vencida puede cambiar de titular sin moverla; solo una fecha nueva debe ser de hoy en adelante.
    if (cambios.fecha !== undefined && cambios.fecha !== actual.fecha) {
      const fecha = cambios.fecha;
      aplicarReglas(() => exigirFechaProgramable(fecha, hoyLima));
    }
    await exigirServicio(this.repo, actual.servicioId);
    await exigirTitular(this.repo, cambios.tecnicoTitularId);

    const actualizada = exigirResultado(comando.id, await this.repo.actualizarSiEditable(comando.id, cambios));

    const anterior: Record<string, unknown> = {};
    for (const campo of Object.keys(cambios) as Array<keyof CambiosVisita>) anterior[campo] = actual[campo];
    await this.auditoria.registrarEvento({
      actorId: comando.actorId,
      actorUsuario: comando.actorUsuario,
      actorRol: comando.actorRol,
      modulo: MODULO_AUDITORIA,
      accion: 'ACTUALIZAR_VISITA',
      entidad: ENTIDAD_AUDITORIA,
      entidadId: comando.id,
      payloadAnterior: anterior,
      payloadNuevo: { ...cambios },
    });
    return actualizada;
  }
}
