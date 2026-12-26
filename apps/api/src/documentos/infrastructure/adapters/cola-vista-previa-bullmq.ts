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
 * Un solo intento: quien mira la pantalla puede volver a pedirla. El registro del trabajo (y con él la revisión del
 * documento a la que está ligado el borrador) vive lo mismo que el archivo: 24 horas.
 */
export const OPCIONES_TRABAJO_VISTA_PREVIA: JobsOptions = {
  attempts: 1,
  removeOnComplete: { age: 86_400, count: 1_000 },
  removeOnFail: { age: 86_400, count: 1_000 },
};

/** Estado del trabajo en BullMQ → estado de la vista previa. Todo lo que no terminó sigue pendiente. */
export function estadoVistaPreviaDe(estado: string): EstadoTrabajoVistaPrevia {
  if (estado === 'completed') return 'LISTA';
  if (estado === 'failed') return 'ERROR';
  return 'PENDIENTE';
}

/**
 * Productor y lector de la cola de vistas previas. Abre la conexión en el primer uso y la reutiliza en todas las
 * consultas (la web consulta cada pocos segundos): una sola cola y un solo oyente de errores por conexión. Solo una
 * conexión rota se descarta y se reemplaza.
 */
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
        ...trabajo.data,
        estado,
        error: estado === 'ERROR' ? trabajo.failedReason || 'No se pudo generar la vista previa' : null,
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
      if (this.cola === cola) this.cola = null;
      void cola.close().catch(() => undefined);
      throw error;
    } finally {
      clearTimeout(temporizador);
    }
  }

  private abrir(): Queue<TrabajoVistaPreviaPdf> {
    if (!this.cola) {
      const cola = this.crearCola();
      // Sin este oyente un Redis caído sería una excepción sin capturar del proceso. Se registra una sola vez, al crear.
      cola.on('error', () => undefined);
      this.cola = cola;
    }
    return this.cola;
  }

  protected crearCola(): Queue<TrabajoVistaPreviaPdf> {
    return new Queue<TrabajoVistaPreviaPdf>(COLA_VISTA_PREVIA_PDF, {
      connection: { ...conexionRedis(), connectTimeout: 3_000, maxRetriesPerRequest: null },
      defaultJobOptions: OPCIONES_TRABAJO_VISTA_PREVIA,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.cola?.close();
    this.cola = null;
  }
}
