import type { DatosInformePdf, PdfRendererPort } from '@gafer/api';

/**
 * Elige el dibujo según el documento, sin bifurcar el ciclo de generación (cola, huella SHA-256, versiones): un
 * documento con datos de Reporte de Inspección de Roedores (GAF-63) usa ese renderizador; cualquier otro, el del informe.
 */
export class RendererPorTipo implements PdfRendererPort {
  constructor(
    private readonly informe: PdfRendererPort,
    private readonly reporteRoedores: PdfRendererPort,
  ) {}

  renderizar(datos: DatosInformePdf): Promise<Buffer> {
    return datos.reporteRoedores ? this.reporteRoedores.renderizar(datos) : this.informe.renderizar(datos);
  }
}
