import { ColaVistaPreviaBullmq, estadoVistaPreviaDe } from './cola-vista-previa-bullmq';

describe('estadoVistaPreviaDe', () => {
  it('traduce el estado del trabajo de BullMQ', () => {
    expect(estadoVistaPreviaDe('completed')).toBe('LISTA');
    expect(estadoVistaPreviaDe('failed')).toBe('ERROR');
    for (const estado of ['waiting', 'active', 'delayed', 'prioritized', 'waiting-children', 'unknown']) {
      expect(estadoVistaPreviaDe(estado)).toBe('PENDIENTE');
    }
  });
});

describe('ColaVistaPreviaBullmq con Redis caído', () => {
  const original = process.env.REDIS_URL;
  afterEach(() => {
    delete process.env.REDIS_ENCOLAR_TIEMPO_MS;
    if (original === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = original;
  });

  it('falla en pocos segundos con un error claro, al encolar y al consultar', async () => {
    process.env.REDIS_URL = 'redis://127.0.0.1:1'; // puerto sin servicio
    process.env.REDIS_ENCOLAR_TIEMPO_MS = '500';
    const cola = new ColaVistaPreviaBullmq();
    const inicio = Date.now();
    await expect(cola.encolar({ documentoId: 'doc-1', solicitudId: 'sol-1' })).rejects.toThrow(/Redis/);
    await expect(cola.consultar('sol-1')).rejects.toThrow(/Redis/);
    expect(Date.now() - inicio).toBeLessThan(4000);
    await cola.onModuleDestroy();
  }, 10_000);
});
