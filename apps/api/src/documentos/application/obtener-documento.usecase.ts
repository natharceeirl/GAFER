import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { EvidenciaDocumento } from '@gafer/contracts';
import {
  DOCUMENTO_REPOSITORY,
  DocumentoDetalleLectura,
  DocumentoRepository,
} from '../domain/ports/documento.repository';
import { VerificarEvidenciasUseCase } from './verificar-evidencias.usecase';

/** Detalle con las fotos y firmas de la inspección del documento y su estado de llegada (GAF-39). */
export interface DocumentoDetalleConEvidencias extends DocumentoDetalleLectura {
  /** Vacío si el documento no sale de una inspección. */
  evidencias: EvidenciaDocumento[];
}

@Injectable()
export class ObtenerDocumentoUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Optional() private readonly verificarEvidencias?: VerificarEvidenciasUseCase,
  ) {}

  async ejecutar(id: string): Promise<DocumentoDetalleConEvidencias> {
    const detalle = await this.repo.obtenerDetalle(id);
    if (!detalle) {
      throw new NotFoundException(`Documento ${id} no encontrado`);
    }
    const evidencias =
      detalle.inspeccionId && this.verificarEvidencias ? await this.verificarEvidencias.ejecutar(detalle.inspeccionId) : [];
    return { ...detalle, evidencias };
  }
}
