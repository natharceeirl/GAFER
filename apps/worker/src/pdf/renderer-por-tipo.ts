import type { DatosInformePdf, PdfRendererPort } from '@gafer/api';

/**
 * Elige el dibujo según el documento, sin bifurcar el ciclo de generación (cola, huella SHA-256, versiones): un
 * documento con datos de Reporte de Inspección de Roedores (GAF-63) usa ese renderizador; uno con datos de Certificado
 * de Saneamiento Ambiental, el del certificado; cualquier otro, el del informe.
 */
export class RendererPorTipo implements PdfRendererPort {
  constructor(
    private readonly informe: PdfRendererPort,
    private readonly reporteRoedores: PdfRendererPort,
    private readonly certificado?: PdfRendererPort,
  ) {}

  renderizar(datos: DatosInformePdf): Promise<Buffer> {
    if (datos.reporteRoedores) return this.reporteRoedores.renderizar(datos);
    if (datos.certificado && this.certificado) return this.certificado.renderizar(datos);
    return this.informe.renderizar(datos);
  }
}
