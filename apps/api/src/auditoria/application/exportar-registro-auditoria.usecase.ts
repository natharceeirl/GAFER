import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { LIMITE_EXPORTACION_AUDITORIA, type ExportacionAuditoriaFiltros } from '@gafer/contracts';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { generarCsvAuditoria, nombreArchivoExportacion } from '../domain/csv-auditoria';
import {
  REGISTRO_AUDITORIA_REPOSITORY,
  RegistroAuditoriaRepository,
} from '../domain/ports/registro-auditoria.repository';
import { ActorAuditoria, exigirAdministrador, filtrosDefinidos } from './actor-auditoria';

export interface ExportacionAuditoria {
  nombreArchivo: string;
  contenido: string;
  filas: number;
}

/**
 * Exporta a CSV los eventos que cumplen los filtros (GAF-75). Con más de LIMITE_EXPORTACION_AUDITORIA eventos no
 * exporta y pide acotar los filtros. La exportación misma queda en el registro (quién, con qué filtros, cuántas filas).
 */
@Injectable()
export class ExportarRegistroAuditoriaUseCase {
  constructor(
    @Inject(REGISTRO_AUDITORIA_REPOSITORY) private readonly repo: RegistroAuditoriaRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  async ejecutar(
    consulta: ExportacionAuditoriaFiltros,
    actor: ActorAuditoria,
    ahora: Date = new Date(),
  ): Promise<ExportacionAuditoria> {
    exigirAdministrador(actor);
    const filtros = filtrosDefinidos(consulta);

    const total = await this.repo.contar(filtros);
    if (total > LIMITE_EXPORTACION_AUDITORIA) {
      throw new UnprocessableEntityException(
        `La exportación tiene ${total} eventos y el máximo es ${LIMITE_EXPORTACION_AUDITORIA}. ` +
          'Acote los filtros (por ejemplo, el rango de fechas) e intente de nuevo.',
      );
    }

    const eventos = await this.repo.listar(filtros, LIMITE_EXPORTACION_AUDITORIA);
    const contenido = generarCsvAuditoria(eventos);

    // Se audita antes de entregar: si no se puede dejar constancia, la exportación no ocurre.
    await this.auditoria.registrarEvento({
      actorId: actor.id,
      actorUsuario: actor.usuario,
      actorRol: actor.rol,
      modulo: 'AUDITORIA',
      accion: 'EXPORTAR_AUDITORIA',
      entidad: 'auditoria_eventos',
      entidadId: 'exportacion',
      payloadNuevo: { filtros, filas: eventos.length },
    });

    return { nombreArchivo: nombreArchivoExportacion(ahora), contenido, filas: eventos.length };
  }
}
