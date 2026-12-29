import { Test } from '@nestjs/testing';
import { Worker } from 'bullmq';
import {
  COLA_VISTA_PREVIA_PDF,
  DOCUMENTO_REPOSITORY,
  DocumentoRepositoryMemory,
  GenerarVistaPreviaUseCase,
  KYSELY_DATABASE,
  LimpiarVistasPreviasUseCase,
  PDF_RENDERER,
  PDF_RENDERER_VISTA_PREVIA,
  TRANSACCION,
  TransaccionMemory,
} from '@gafer/api';
import { WorkerModule } from '../worker.module';
import { RendererBorrador } from '../pdf/marca-borrador';
import { GenerarVistaPreviaConsumer } from './generar-vista-previa.consumer';
import { LimpiadorVistasPrevias } from './limpiar-vistas-previas';

jest.mock('bullmq', () => ({
  ...jest.requireActual('bullmq'),
  Worker: jest.fn(() => ({ on: jest.fn() })),
}));

const TRABAJO = { documentoId: 'doc-1', solicitudId: 'sol-1', revision: 'ENVIADO_A_REVISION|v1|t3|x', solicitadaEn: '2026-12-24T15:00:00.000Z' };

describe('GenerarVistaPreviaConsumer', () => {
  it('delega cada trabajo en el caso de uso de apps/api', async () => {
    const generar = { ejecutar: jest.fn().mockResolvedValue(undefined) };
    const consumer = new GenerarVistaPreviaConsumer(generar as unknown as GenerarVistaPreviaUseCase);
    await consumer.procesar(TRABAJO);
    expect(generar.ejecutar).toHaveBeenCalledWith(TRABAJO);
  });

  it('un fallo se propaga: la cola deja el trabajo en error y la web lo muestra', async () => {
    const generar = { ejecutar: jest.fn().mockRejectedValue(new Error('MinIO caído')) };
    const consumer = new GenerarVistaPreviaConsumer(generar as unknown as GenerarVistaPreviaUseCase);
    await expect(consumer.procesar(TRABAJO)).rejects.toThrow('MinIO caído');
  });

  it('el módulo arma la vista previa con el mismo renderizador del PDF final, marcado como borrador', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] })
      .overrideProvider(KYSELY_DATABASE)
      .useValue({})
      .overrideProvider(DOCUMENTO_REPOSITORY)
      .useValue(new DocumentoRepositoryMemory())
      .overrideProvider(TRANSACCION)
      .useValue(new TransaccionMemory())
      .compile();
    expect(moduleRef.get(GenerarVistaPreviaConsumer)).toBeInstanceOf(GenerarVistaPreviaConsumer);
    expect(moduleRef.get(GenerarVistaPreviaUseCase)).toBeInstanceOf(GenerarVistaPreviaUseCase);
    const borrador = moduleRef.get(PDF_RENDERER_VISTA_PREVIA);
    expect(borrador).toBeInstanceOf(RendererBorrador);
    expect(borrador.base).toBe(moduleRef.get(PDF_RENDERER));
    expect(moduleRef.get(LimpiarVistasPreviasUseCase)).toBeInstanceOf(LimpiarVistasPreviasUseCase);
    expect(moduleRef.get(LimpiadorVistasPrevias)).toBeInstanceOf(LimpiadorVistasPrevias);
    await moduleRef.close();
  });

  it('estaEscuchando: falso antes de iniciar', () => {
    expect(new GenerarVistaPreviaConsumer({} as GenerarVistaPreviaUseCase).estaEscuchando()).toBe(false);
  });

  it.each<[string | undefined, number]>([
    [undefined, 1],
    ['3', 3],
  ])('usa WORKER_VISTA_PREVIA_CONCURRENCY=%s con concurrencia %i', (valor, esperada) => {
    const env: NodeJS.ProcessEnv = { ...process.env, WORKER_PDF_CONCURRENCY: '7' };
    if (valor === undefined) delete env.WORKER_VISTA_PREVIA_CONCURRENCY;
    else env.WORKER_VISTA_PREVIA_CONCURRENCY = valor;

    const restaurarEnv = jest.replaceProperty(process, 'env', env);
    jest.mocked(Worker).mockClear();
    try {
      new GenerarVistaPreviaConsumer({} as GenerarVistaPreviaUseCase).iniciar();
      expect(Worker).toHaveBeenCalledWith(
        COLA_VISTA_PREVIA_PDF,
        expect.any(Function),
        expect.objectContaining({ concurrency: esperada }),
      );
    } finally {
      restaurarEnv.restore();
    }
  });
});
