import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { EstadoVistaPrevia } from '@gafer/contracts';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { ALMACEN_PDF, AlmacenPdfPort } from '../domain/ports/pdf.ports';
import { COLA_VISTA_PREVIA, ColaVistaPreviaPort } from '../domain/ports/vista-previa.port';
import { admiteVistaPrevia, claveVistaPrevia, motivoSinVistaPrevia } from '../domain/vista-previa';

export interface VistaPreviaDescargable {
  contenido: Buffer;
  nombreArchivo: string;
}

const NO_EXISTE = 'La vista previa no existe o ya venció. Pida una nueva.';

/**
 * Estado y archivo de una vista previa pedida. Solo se entrega mientras el documento sigue en revisión u observado:
 * aprobado, ya existe el PDF final y el borrador deja de valer. La solicitud debe ser de ese mismo documento.
 */
@Injectable()
export class ConsultarVistaPreviaUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(COLA_VISTA_PREVIA) private readonly cola: ColaVistaPreviaPort,
    @Inject(ALMACEN_PDF) private readonly almacen: AlmacenPdfPort,
  ) {}

  async estado(id: string, solicitudId: string): Promise<EstadoVistaPrevia> {
    await this.documentoRevisable(id);
    const trabajo = await this.cola.consultar(solicitudId);
    if (!trabajo || trabajo.documentoId !== id) throw new NotFoundException(NO_EXISTE);
    return { solicitudId, estado: trabajo.estado, error: trabajo.estado === 'ERROR' ? trabajo.error : null };
  }

  async pdf(id: string, solicitudId: string): Promise<VistaPreviaDescargable> {
    const documento = await this.documentoRevisable(id);
    // La clave sale del documento y de la solicitud: una solicitud ajena nunca apunta a un archivo de este documento.
    const contenido = await this.almacen.obtener(claveVistaPrevia(id, solicitudId));
    if (!contenido) throw new NotFoundException(NO_EXISTE);
    return { contenido, nombreArchivo: `BORRADOR-${documento.codigo}.pdf` };
  }

  private async documentoRevisable(id: string) {
    const documento = await this.repo.buscarPorId(id);
    if (!documento) throw new NotFoundException(`Documento ${id} no encontrado`);
    if (!admiteVistaPrevia(documento.getEstado())) throw new ConflictException(motivoSinVistaPrevia(documento.codigo, documento.getEstado()));
    return documento;
  }
}
