import { Inject, Injectable } from '@nestjs/common';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { ALMACEN_PDF, AlmacenPdfPort, DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort, PdfRendererPort } from '../domain/ports/pdf.ports';
import { PDF_RENDERER_VISTA_PREVIA, TrabajoVistaPreviaPdf } from '../domain/ports/vista-previa.port';
import { admiteVistaPrevia, claveVistaPrevia, motivoSinVistaPrevia } from '../domain/vista-previa';

/**
 * Lo ejecuta `apps/worker` al sacar un trabajo de la cola de vistas previas. Usa el mismo cargador de datos que el PDF
 * final (`DocumentoPdfDatosPort`) y un renderizador que agrega la marca "BORRADOR". Solo lee el documento: no lo
 * guarda, no calcula la huella SHA-256, no crea versión y no toca la clave del PDF emitido.
 */
@Injectable()
export class GenerarVistaPreviaUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(DOCUMENTO_PDF_DATOS) private readonly datos: DocumentoPdfDatosPort,
    @Inject(PDF_RENDERER_VISTA_PREVIA) private readonly renderer: PdfRendererPort,
    @Inject(ALMACEN_PDF) private readonly almacen: AlmacenPdfPort,
  ) {}

  async ejecutar({ documentoId, solicitudId }: TrabajoVistaPreviaPdf): Promise<void> {
    const documento = await this.repo.buscarPorId(documentoId);
    if (!documento) throw new Error(`Documento ${documentoId} no encontrado`);
    // Pudo aprobarse mientras el trabajo esperaba en la cola: entonces ya tiene (o tendrá) su PDF final.
    if (!admiteVistaPrevia(documento.getEstado())) throw new Error(motivoSinVistaPrevia(documento.codigo, documento.getEstado()));

    const datos = await this.datos.cargar(documentoId);
    if (!datos) throw new Error(`Documento ${documentoId}: no se encontraron los datos para armar la vista previa`);
    const contenido = await this.renderer.renderizar(datos);
    await this.almacen.guardar(claveVistaPrevia(documentoId, solicitudId), contenido);
  }
}
