import { createHash } from 'crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { ALMACEN_PDF, AlmacenPdfPort } from '../domain/ports/pdf.ports';
import { PdfDescargable, PdfIntegridadException } from './obtener-pdf-documento.usecase';

export interface PdfVersionDescargable extends PdfDescargable {
  version: number;
}

/** GAF-51: entrega el PDF de una versión anterior (reemplazada al reabrir el documento), verificando su huella. */
@Injectable()
export class ObtenerPdfVersionDocumentoUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(ALMACEN_PDF) private readonly almacen: AlmacenPdfPort,
  ) {}

  async ejecutar(id: string, version: number): Promise<PdfVersionDescargable> {
    const archivada = await this.repo.buscarVersionPdf(id, version);
    if (!archivada) throw new NotFoundException(`La versión ${version} del PDF del documento ${id} no existe`);

    const contenido = await this.almacen.obtener(archivada.storageKey);
    if (!contenido) {
      throw new NotFoundException(
        `El archivo de la versión ${version} del PDF del documento ${archivada.codigo} no se encontró en el almacenamiento`,
      );
    }
    const huellaActual = createHash('sha256').update(contenido).digest('hex');
    if (huellaActual !== archivada.sha256) {
      throw new PdfIntegridadException(
        id,
        `La versión ${version} del PDF del documento ${archivada.codigo} no coincide con su huella SHA-256 registrada: el archivo fue alterado o está corrupto y no se entrega`,
      );
    }
    return {
      contenido,
      nombreArchivo: `${archivada.codigo}-v${version}.pdf`,
      codigo: archivada.codigo,
      sha256: huellaActual,
      version,
    };
  }
}
