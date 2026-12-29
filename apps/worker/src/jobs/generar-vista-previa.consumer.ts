import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import { COLA_VISTA_PREVIA_PDF, conexionRedis, GenerarVistaPreviaUseCase, TrabajoVistaPreviaPdf } from '@gafer/api';

/**
 * Consumidor de la cola `vista-previa-pdf`: dibuja el borrador de un reporte en revisión (spec §8.3) con el mismo
 * generador del PDF final. La lógica vive en `GenerarVistaPreviaUseCase` (apps/api). Un fallo se propaga: la cola deja el trabajo en
 * error (un solo intento) y la web lo informa para que se pida de nuevo.
 */
@Injectable()
export class GenerarVistaPreviaConsumer implements OnModuleDestroy {
  private readonly logger = new Logger(GenerarVistaPreviaConsumer.name);
  private worker: Worker<TrabajoVistaPreviaPdf> | null = null;

  constructor(private readonly generar: GenerarVistaPreviaUseCase) {}

  async procesar(trabajo: TrabajoVistaPreviaPdf): Promise<void> {
    await this.generar.ejecutar(trabajo);
    this.logger.log(`Vista previa ${trabajo.solicitudId} del documento ${trabajo.documentoId} lista`);
  }

  /** Empieza a escuchar la cola de Redis (`REDIS_URL`). */
  iniciar(concurrencia = Number(process.env.WORKER_VISTA_PREVIA_CONCURRENCY ?? 1)): void {
    if (this.worker) return;
    this.worker = new Worker<TrabajoVistaPreviaPdf>(COLA_VISTA_PREVIA_PDF, (job: Job<TrabajoVistaPreviaPdf>) => this.procesar(job.data), {
      connection: conexionRedis(),
      concurrency: concurrencia,
    });
    this.worker.on('failed', (job, error) => this.logger.error(`Falló la vista previa del documento ${job?.data.documentoId}: ${error.message}`));
    this.worker.on('error', (error) => this.logger.error(`Error del worker de vistas previas: ${error.message}`));
  }

  /** ¿El worker de BullMQ está iniciado y corriendo? Lo usa el latido del healthcheck. */
  estaEscuchando(): boolean {
    return this.worker?.isRunning() ?? false;
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    this.worker = null;
  }
}
