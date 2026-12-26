import { randomUUID } from 'crypto';
import { ConflictException, Inject, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import type { EstadoVistaPrevia } from '@gafer/contracts';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import {
  ALMACEN_VISTA_PREVIA,
  AlmacenVistaPreviaPort,
  COLA_VISTA_PREVIA,
  ColaVistaPreviaPort,
  RELOJ_VISTA_PREVIA,
} from '../domain/ports/vista-previa.port';
import { admiteVistaPrevia, motivoSinVistaPrevia, revisionDocumento } from '../domain/vista-previa';

/**
 * Pide al worker la vista previa (borrador) del PDF de un reporte en revisión u observado (spec §8.3). Solo encola: no
 * cambia el documento, no toca su PDF ni su numeración. Cada pedido es una solicitud nueva ligada a la revisión actual
 * del documento, y reemplaza al borrador anterior del mismo documento (que se borra).
 */
@Injectable()
export class SolicitarVistaPreviaUseCase {
  private readonly logger = new Logger(SolicitarVistaPreviaUseCase.name);

  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(COLA_VISTA_PREVIA) private readonly cola: ColaVistaPreviaPort,
    @Inject(ALMACEN_VISTA_PREVIA) private readonly almacen: AlmacenVistaPreviaPort,
    @Optional() @Inject(RELOJ_VISTA_PREVIA) private readonly ahora: () => Date = () => new Date(),
  ) {}

  async ejecutar(id: string): Promise<EstadoVistaPrevia> {
    const detalle = await this.repo.obtenerDetalle(id);
    if (!detalle) throw new NotFoundException(`Documento ${id} no encontrado`);
    if (!admiteVistaPrevia(detalle.tipo, detalle.estado)) throw new ConflictException(motivoSinVistaPrevia(detalle.tipo, detalle.estado));

    // El borrador anterior deja de servir: se borra antes de pedir otro. Si el almacenamiento falla, lo quitará el
    // limpiador del worker (24 h); no es motivo para negar la vista previa.
    try {
      await this.almacen.eliminarDeDocumento(id);
    } catch (error) {
      this.logger.warn(`No se pudieron borrar las vistas previas anteriores del documento ${id}: ${(error as Error).message}`);
    }

    const solicitudId = randomUUID();
    try {
      await this.cola.encolar({ documentoId: id, solicitudId, revision: revisionDocumento(detalle), solicitadaEn: this.ahora().toISOString() });
    } catch (error) {
      this.logger.error(`No se pudo encolar la vista previa del documento ${id}: ${(error as Error).message}`);
      throw new ServiceUnavailableException('No se pudo preparar la vista previa en este momento. Inténtelo de nuevo en unos minutos.');
    }
    return { solicitudId, estado: 'PENDIENTE', error: null };
  }
}
