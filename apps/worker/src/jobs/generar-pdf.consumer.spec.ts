import { Test } from '@nestjs/testing';
import {
  DOCUMENTO_REPOSITORY,
  DocumentoRepositoryMemory,
  GenerarPdfDocumentoUseCase,
  KYSELY_DATABASE,
  PDF_RENDERER,
  TRANSACCION,
  TransaccionMemory,
} from '@gafer/api';
import { WorkerModule } from '../worker.module';
import { InformeConAnexosRenderer } from '../pdf/informe-con-anexos.renderer';
import { GenerarPdfConsumer } from './generar-pdf.consumer';

describe('GenerarPdfConsumer', () => {
  it('delega cada trabajo en el caso de uso de apps/api (no lo duplica)', async () => {
    const generar = { ejecutar: jest.fn().mockResolvedValue(undefined) };
    const consumer = new GenerarPdfConsumer(generar as unknown as GenerarPdfDocumentoUseCase);
    await consumer.procesar({ documentoId: 'doc-1' });
    expect(generar.ejecutar).toHaveBeenCalledWith('doc-1');
  });

  it('un fallo del caso de uso se propaga para que la cola reintente (no se traga)', async () => {
    const generar = { ejecutar: jest.fn().mockRejectedValue(new Error('MinIO caído')) };
    const consumer = new GenerarPdfConsumer(generar as unknown as GenerarPdfDocumentoUseCase);
    await expect(consumer.procesar({ documentoId: 'doc-1' })).rejects.toThrow('MinIO caído');
  });

  it('el módulo del worker arma el caso de uso con el informe y sus anexos detrás del puerto (GAF-50)', async () => {
    // Sin PostgreSQL: la conexión y el repositorio se sustituyen por dobles en memoria.
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(KYSELY_DATABASE)
      .useValue({})
      .overrideProvider(DOCUMENTO_REPOSITORY)
      .useValue(new DocumentoRepositoryMemory())
      .overrideProvider(TRANSACCION)
      .useValue(new TransaccionMemory())
      .compile();
    expect(moduleRef.get(GenerarPdfConsumer)).toBeInstanceOf(GenerarPdfConsumer);
    expect(moduleRef.get(GenerarPdfDocumentoUseCase)).toBeInstanceOf(GenerarPdfDocumentoUseCase);
    expect(moduleRef.get(PDF_RENDERER)).toBeInstanceOf(InformeConAnexosRenderer);
    await moduleRef.close();
  });
});
