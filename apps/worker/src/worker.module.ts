import { Module } from '@nestjs/common';
import {
  DatabaseModule,
  DocumentosModule,
  GenerarPdfDocumentoUseCase,
  GenerarVistaPreviaUseCase,
  LECTOR_ANEXOS,
  LectorAnexosPort,
  LimpiarVistasPreviasUseCase,
  PDF_RENDERER,
  PDF_RENDERER_VISTA_PREVIA,
  PdfRendererPort,
  StorageModule,
} from '@gafer/api';
import { GenerarPdfConsumer } from './jobs/generar-pdf.consumer';
import { PdfkitInformeRenderer } from './pdf/pdfkit-informe.renderer';
import { InformeConAnexosRenderer, limiteAnexosBytes } from './pdf/informe-con-anexos.renderer';
import { PdfkitReporteRoedoresRenderer } from './pdf/reporte-roedores.renderer';
import { RendererPorTipo } from './pdf/renderer-por-tipo';
import { PdfkitCertificadoRenderer } from './pdf/certificado.renderer';
import { RendererBorrador } from './pdf/marca-borrador';
import { GenerarVistaPreviaConsumer } from './jobs/generar-vista-previa.consumer';
import { LimpiadorVistasPrevias } from './jobs/limpiar-vistas-previas';

@Module({
  imports: [DatabaseModule, StorageModule, DocumentosModule],
  providers: [
    GenerarPdfDocumentoUseCase,
    // El motor de PDF se elige aquí (puerto PdfRendererPort): pdfkit dibuja el informe y pdf-lib le une el índice y
    // los anexos de los insumos consumidos (GAF-50). El tope total de anexos sale de PDF_ANEXOS_MAX_MB. El Reporte de
    // Inspección de Roedores (GAF-63) y el Certificado de Saneamiento Ambiental (una hoja) tienen su propio dibujo y no
    // llevan anexos de insumos.
    {
      provide: PDF_RENDERER,
      useFactory: (lector: LectorAnexosPort) =>
        new RendererPorTipo(
          new InformeConAnexosRenderer(new PdfkitInformeRenderer(), lector, limiteAnexosBytes()),
          new PdfkitReporteRoedoresRenderer(),
          new PdfkitCertificadoRenderer(),
        ),
      inject: [LECTOR_ANEXOS],
    },
    GenerarPdfConsumer,
    // Spec §8.3: vista previa (borrador) de un reporte en revisión. El MISMO renderizador del PDF final y encima la
    // marca "BORRADOR" en cada hoja. Su caso de uso no calcula huella ni guarda en la clave del PDF final; los
    // borradores de más de 24 horas se limpian cada hora.
    {
      provide: PDF_RENDERER_VISTA_PREVIA,
      useFactory: (final: PdfRendererPort) => new RendererBorrador(final),
      inject: [PDF_RENDERER],
    },
    GenerarVistaPreviaUseCase,
    GenerarVistaPreviaConsumer,
    LimpiarVistasPreviasUseCase,
    LimpiadorVistasPrevias,
  ],
})
export class WorkerModule {}
