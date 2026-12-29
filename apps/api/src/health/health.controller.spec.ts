import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { Kysely, PostgresDialect } from 'kysely';
import request from 'supertest';
import { KYSELY_DATABASE } from '../database/database.module';
import type { GaferDatabase } from '../database/types';
import { HealthModule } from './health.module';

jest.mock('ioredis');

describe('GET /api/health', () => {
  const query = jest.fn();
  const db = new Kysely<GaferDatabase>({
    dialect: new PostgresDialect({
      pool: {
        connect: async () => ({ query, release: jest.fn() }),
        end: async () => undefined,
        options: {},
      },
    }),
  });
  const redis = { connect: jest.fn(), ping: jest.fn(), disconnect: jest.fn(), on: jest.fn() };
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [HealthModule] })
      .overrideProvider(KYSELY_DATABASE)
      .useValue(db)
      .compile();
    app = modulo.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    await app.init();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    query.mockResolvedValue({ command: 'SELECT', rowCount: 1, rows: [{ '?column?': 1 }] });
    redis.connect.mockResolvedValue(undefined);
    redis.ping.mockResolvedValue('PONG');
    jest.mocked(Redis).mockImplementation(() => redis as unknown as Redis);
  });

  afterAll(async () => {
    await app.close();
    await db.destroy();
  });

  it('responde 200 cuando las dos dependencias funcionan y cierra la conexión Redis', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200, {
      status: 'ok', checks: { postgres: 'up', redis: 'up' },
    });

    expect(query).toHaveBeenCalledWith('SELECT 1', []);
    expect(Redis).toHaveBeenCalledWith(expect.objectContaining({ enableOfflineQueue: false, maxRetriesPerRequest: 1 }));
    expect(redis.connect).toHaveBeenCalledTimes(1);
    expect(redis.ping).toHaveBeenCalledTimes(1);
    expect(redis.disconnect).toHaveBeenCalledTimes(1);
  });

  it('responde 503 si falla PostgreSQL', async () => {
    query.mockRejectedValueOnce(new Error('PostgreSQL no disponible'));

    await request(app.getHttpServer()).get('/api/health').expect(503, {
      status: 'degraded', checks: { postgres: 'down', redis: 'up' },
    });
  });

  it('responde 503 si falla Redis y cierra su conexión', async () => {
    redis.ping.mockRejectedValueOnce(new Error('Redis no disponible'));

    await request(app.getHttpServer()).get('/api/health').expect(503, {
      status: 'degraded', checks: { postgres: 'up', redis: 'down' },
    });
    expect(redis.disconnect).toHaveBeenCalledTimes(1);
  });

  it('omite detalles sensibles incluso si fallan las dos conexiones', async () => {
    query.mockRejectedValueOnce(new Error('postgresql://usuario:secreto@postgres.interno'));
    redis.connect.mockRejectedValueOnce(new Error('redis://usuario:secreto@redis.interno'));

    await request(app.getHttpServer()).get('/api/health').expect(503, {
      status: 'degraded', checks: { postgres: 'down', redis: 'down' },
    });
    expect(redis.ping).not.toHaveBeenCalled();
    expect(redis.disconnect).toHaveBeenCalledTimes(1);
  });

  it('responde 503 si los dos chequeos se quedan esperando y desconecta Redis', async () => {
    query.mockReturnValueOnce(new Promise(() => undefined));
    redis.ping.mockReturnValueOnce(new Promise(() => undefined));

    await request(app.getHttpServer()).get('/api/health').timeout(3_000).expect(503, {
      status: 'degraded', checks: { postgres: 'down', redis: 'down' },
    });
    expect(redis.disconnect).toHaveBeenCalledTimes(1);
  });
});
