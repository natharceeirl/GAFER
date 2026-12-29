import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import Redis, { type RedisOptions } from 'ioredis';
import { type Kysely, sql } from 'kysely';
import { Public } from '../auth/infrastructure/decorators/public.decorator';
import { KYSELY_DATABASE } from '../database/database.module';
import type { GaferDatabase } from '../database/types';
import { conexionRedis } from '../documentos/infrastructure/adapters/cola-pdf-bullmq';

const LIMITE_MS = 2_000;
type EstadoDependencia = 'up' | 'down';

@Controller()
export class HealthController {
  constructor(@Inject(KYSELY_DATABASE) private readonly db: Kysely<GaferDatabase>) {}

  @Public()
  @Get('health')
  async consultar(@Res({ passthrough: true }) res: Response) {
    const [postgres, redis] = await Promise.all([this.comprobarPostgres(), this.comprobarRedis()]);
    const checks = { postgres, redis };
    if (postgres === 'up' && redis === 'up') return { status: 'ok', checks };

    res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: 'degraded', checks };
  }

  private async comprobarPostgres(): Promise<EstadoDependencia> {
    try {
      await sql`SELECT 1`.execute(this.db, { signal: AbortSignal.timeout(LIMITE_MS) });
      return 'up';
    } catch {
      return 'down';
    }
  }

  private async comprobarRedis(): Promise<EstadoDependencia> {
    let redis: Redis | undefined;
    let temporizador: NodeJS.Timeout | undefined;
    try {
      const cliente = new Redis({
        ...(conexionRedis() as RedisOptions),
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: LIMITE_MS,
        retryStrategy: () => undefined,
      });
      redis = cliente;
      cliente.on('error', () => undefined);

      // El plazo cubre la conexión y el PING juntos.
      return await Promise.race([
        cliente.connect().then<EstadoDependencia>(async () => (await cliente.ping()) === 'PONG' ? 'up' : 'down'),
        new Promise<'down'>((resolver) => {
          temporizador = setTimeout(() => resolver('down'), LIMITE_MS);
        }),
      ]);
    } catch {
      return 'down';
    } finally {
      clearTimeout(temporizador);
      redis?.disconnect();
    }
  }
}
