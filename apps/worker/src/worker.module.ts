import { Module } from '@nestjs/common';
import {
  DatabaseModule,
  DocumentosModule,
  GenerarPdfDocumentoUseCase,
  LECTOR_ANEXOS,
  LectorAnexosPort,
  PDF_RENDERER,
  StorageModule,
} from '@gafer/api';
import { GenerarPdfConsumer } from './jobs/generar-pdf.consumer';
import { PdfkitInformeRenderer } from './pdf/pdfkit-informe.renderer';
import { InformeConAnexosRenderer, limiteAnexosBytes } from './pdf/informe-con-anexos.renderer';

@Module({
  imports: [DatabaseModule, StorageModule, DocumentosModule],
  providers: [
    GenerarPdfDocumentoUseCase,
    // El motor de PDF se elige aquí (puerto PdfRendererPort): pdfkit dibuja el informe y pdf-lib le une el índice y
    // los anexos de los insumos consumidos (GAF-50). El tope total de anexos sale de PDF_ANEXOS_MAX_MB.
    {
      provide: PDF_RENDERER,
      useFactory: (lector: LectorAnexosPort) => new InformeConAnexosRenderer(new PdfkitInformeRenderer(), lector, limiteAnexosBytes()),
      inject: [LECTOR_ANEXOS],
    },
    GenerarPdfConsumer,
  ],
})
export class WorkerModule {}
