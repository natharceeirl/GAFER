import { randomUUID } from 'crypto';
import { ConflictException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { EstadoVistaPrevia } from '@gafer/contracts';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { COLA_VISTA_PREVIA, ColaVistaPreviaPort } from '../domain/ports/vista-previa.port';
import { admiteVistaPrevia, motivoSinVistaPrevia } from '../domain/vista-previa';

/**
 * Pide al worker la vista previa (borrador) del PDF de un documento en revisión u observado. Solo encola: no cambia el
 * documento, no toca su PDF ni su numeración. Cada pedido es una solicitud nueva, para que el borrador refleje las
 * fotos y firmas que llegaron hasta ese momento.
 */
@Injectable()
export class SolicitarVistaPreviaUseCase {
  private readonly logger = new Logger(SolicitarVistaPreviaUseCase.name);

  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(COLA_VISTA_PREVIA) private readonly cola: ColaVistaPreviaPort,
  ) {}

  async ejecutar(id: string): Promise<EstadoVistaPrevia> {
    const documento = await this.repo.buscarPorId(id);
    if (!documento) throw new NotFoundException(`Documento ${id} no encontrado`);
    if (!admiteVistaPrevia(documento.getEstado())) throw new ConflictException(motivoSinVistaPrevia(documento.codigo, documento.getEstado()));

    const solicitudId = randomUUID();
    try {
      await this.cola.encolar({ documentoId: id, solicitudId });
    } catch (error) {
      this.logger.error(`No se pudo encolar la vista previa del documento ${id}: ${(error as Error).message}`);
      throw new ServiceUnavailableException('No se pudo preparar la vista previa en este momento. Inténtelo de nuevo en unos minutos.');
    }
    return { solicitudId, estado: 'PENDIENTE', error: null };
  }
}
