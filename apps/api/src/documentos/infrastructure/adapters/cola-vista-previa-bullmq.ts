import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { JobsOptions, Queue } from 'bullmq';
import {
  COLA_VISTA_PREVIA_PDF,
  ColaVistaPreviaPort,
  ConsultaTrabajoVistaPrevia,
  EstadoTrabajoVistaPrevia,
  TrabajoVistaPreviaPdf,
} from '../../domain/ports/vista-previa.port';
import { conexionRedis } from './cola-pdf-bullmq';

/**
 * Un solo intento: quien mira la pantalla puede volver a pedirla. El registro del trabajo vive una hora, lo
 * suficiente para que la web consulte su estado; después la solicitud "ya venció".
 */
export const OPCIONES_TRABAJO_VISTA_PREVIA: JobsOptions = {
  attempts: 1,
  removeOnComplete: { age: 3_600, count: 500 },
  removeOnFail: { age: 3_600, count: 500 },
};

/** Estado del trabajo en BullMQ → estado de la vista previa. Todo lo que no terminó sigue pendiente. */
export function estadoVistaPreviaDe(estado: string): EstadoTrabajoVistaPrevia {
  if (estado === 'completed') return 'LISTA';
  if (estado === 'failed') return 'ERROR';
  return 'PENDIENTE';
}

/** Productor y lector de la cola de vistas previas. Como `ColaPdfBullmq`, abre la conexión en el primer uso. */
@Injectable()
export class ColaVistaPreviaBullmq implements ColaVistaPreviaPort, OnModuleDestroy {
  private cola: Queue<TrabajoVistaPreviaPdf> | null = null;

  private get tiempoMaximoMs(): number {
    return Number(process.env.REDIS_ENCOLAR_TIEMPO_MS ?? 5_000);
  }

  async encolar(trabajo: TrabajoVistaPreviaPdf): Promise<void> {
    // El id del trabajo es la solicitud: así la web consulta su estado sin otro registro.
    await this.conLimite((cola) => cola.add('vista-previa', trabajo, { jobId: trabajo.solicitudId }));
  }

  async consultar(solicitudId: string): Promise<ConsultaTrabajoVistaPrevia | null> {
    return this.conLimite(async (cola) => {
      const trabajo = await cola.getJob(solicitudId);
      if (!trabajo) return null;
      const estado = estadoVistaPreviaDe(await trabajo.getState());
      return {
        documentoId: trabajo.data.documentoId,
        estado,
        error: estado === 'ERROR' ? (trabajo.failedReason || 'No se pudo generar la vista previa') : null,
      };
    });
  }

  /** Con Redis caído BullMQ reintenta sin rendirse: sin este límite la petición HTTP quedaría colgada. */
  private async conLimite<T>(operacion: (cola: Queue<TrabajoVistaPreviaPdf>) => Promise<T>): Promise<T> {
    const cola = this.abrir();
    let temporizador: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        operacion(cola),
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(() => rechazar(new Error(`Redis no respondió en ${this.tiempoMaximoMs} ms`)), this.tiempoMaximoMs);
        }),
      ]);
    } catch (error) {
      // Se descarta la conexión rota: el próximo intento abre una nueva.
      this.cola = null;
      void cola.close().catch(() => undefined);
      throw error;
    } finally {
      clearTimeout(temporizador);
    }
  }

  private abrir(): Queue<TrabajoVistaPreviaPdf> {
    this.cola ??= new Queue<TrabajoVistaPreviaPdf>(COLA_VISTA_PREVIA_PDF, {
      connection: { ...conexionRedis(), connectTimeout: 3_000, maxRetriesPerRequest: null },
      defaultJobOptions: OPCIONES_TRABAJO_VISTA_PREVIA,
    });
    // Sin este oyente un Redis caído sería una excepción sin capturar del proceso.
    this.cola.on('error', () => undefined);
    return this.cola;
  }

  async onModuleDestroy(): Promise<void> {
    await this.cola?.close();
  }
}
