import 'reflect-metadata';
import { config } from 'dotenv';

config();

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { conexionRedis } from '@gafer/api';
import Redis, { type RedisOptions } from 'ioredis';
import { WorkerModule } from './worker.module';
import { GenerarPdfConsumer } from './jobs/generar-pdf.consumer';
import { GenerarVistaPreviaConsumer } from './jobs/generar-vista-previa.consumer';
import { LimpiadorVistasPrevias } from './jobs/limpiar-vistas-previas';
import { iniciarLatido } from './salud/latido';

async function bootstrap() {
  const logger = new Logger('Worker');
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  const consumer = app.get(GenerarPdfConsumer);
  consumer.iniciar();
  const vistaPrevia = app.get(GenerarVistaPreviaConsumer);
  vistaPrevia.iniciar();
  app.get(LimpiadorVistasPrevias).iniciar();

  // Healthcheck: late mientras la cola está activa y Redis responde (sin cola offline: un PING sin conexión falla al instante).
  const redisSalud = new Redis({ ...(conexionRedis() as RedisOptions), enableOfflineQueue: false, maxRetriesPerRequest: 1 });
  redisSalud.on('error', () => undefined); // el worker de BullMQ ya registra los errores de Redis
  // Al recibir SIGTERM, enableShutdownHooks cierra la app y vuelve a emitir la señal: cerramos también la conexión de salud.
  const detenerLatido = iniciarLatido(
    async () => consumer.estaEscuchando() && vistaPrevia.estaEscuchando() && (await redisSalud.ping()) === 'PONG',
  );
  const cerrarRecursosSalud = () => {
    detenerLatido?.();
    redisSalud.disconnect();
  };
  process.once('SIGTERM', cerrarRecursosSalud);
  process.once('SIGINT', cerrarRecursosSalud);

  logger.log('Worker listo — a la espera de jobs (PDF; fotos y alertas de vencimiento aún sin implementar).');
}
bootstrap();
