import type { Queue } from 'bullmq';
import { ColaVistaPreviaBullmq, estadoVistaPreviaDe } from './cola-vista-previa-bullmq';
import type { TrabajoVistaPreviaPdf } from '../../domain/ports/vista-previa.port';

const TRABAJO: TrabajoVistaPreviaPdf = {
  documentoId: 'doc-1',
  solicitudId: 'sol-1',
  revision: 'ENVIADO_A_REVISION|v1|t3|2026-12-24T15:00:00.000Z',
  solicitadaEn: '2026-12-24T15:00:00.000Z',
};

/** Cola de BullMQ simulada: cuenta oyentes y guarda los trabajos en memoria. */
function colaFalsa() {
  const trabajos = new Map<string, { data: TrabajoVistaPreviaPdf; estado: string; failedReason?: string }>();
  const oyentes: string[] = [];
  const cola = {
    add: jest.fn(async (_nombre: string, data: TrabajoVistaPreviaPdf, opciones: { jobId: string }) => {
      trabajos.set(opciones.jobId, { data, estado: 'waiting' });
    }),
    getJob: jest.fn(async (id: string) => {
      const t = trabajos.get(id);
      return t ? { data: t.data, failedReason: t.failedReason, getState: async () => t.estado } : undefined;
    }),
    on: jest.fn((evento: string): unknown => {
      oyentes.push(evento);
      return undefined;
    }),
    close: jest.fn(async () => undefined),
  };
  return { cola, trabajos, oyentes };
}

class ColaConFalsa extends ColaVistaPreviaBullmq {
  creadas = 0;
  constructor(private readonly falsa: ReturnType<typeof colaFalsa>['cola']) {
    super();
  }
  protected override crearCola(): Queue<TrabajoVistaPreviaPdf> {
    this.creadas++;
    return this.falsa as unknown as Queue<TrabajoVistaPreviaPdf>;
  }
}

describe('estadoVistaPreviaDe', () => {
  it('traduce el estado del trabajo de BullMQ', () => {
    expect(estadoVistaPreviaDe('completed')).toBe('LISTA');
    expect(estadoVistaPreviaDe('failed')).toBe('ERROR');
    for (const estado of ['waiting', 'active', 'delayed', 'prioritized', 'waiting-children', 'unknown']) {
      expect(estadoVistaPreviaDe(estado)).toBe('PENDIENTE');
    }
  });
});

describe('ColaVistaPreviaBullmq', () => {
  it('abre la conexión una sola vez y registra un solo oyente de errores, por muchas consultas que reciba', async () => {
    const { cola, oyentes } = colaFalsa();
    const adaptador = new ColaConFalsa(cola);
    await adaptador.encolar(TRABAJO);
    for (let i = 0; i < 20; i++) await adaptador.consultar('sol-1');
    expect(adaptador.creadas).toBe(1);
    expect(oyentes.filter((e) => e === 'error')).toHaveLength(1);
  });

  it('el id del trabajo es la solicitud y la consulta devuelve la revisión y el momento del pedido', async () => {
    const { cola, trabajos } = colaFalsa();
    const adaptador = new ColaConFalsa(cola);
    await adaptador.encolar(TRABAJO);
    expect(cola.add).toHaveBeenCalledWith('vista-previa', TRABAJO, { jobId: 'sol-1' });
    expect(await adaptador.consultar('sol-1')).toEqual({ ...TRABAJO, estado: 'PENDIENTE', error: null });
    trabajos.set('sol-1', { data: TRABAJO, estado: 'failed', failedReason: 'imagen corrupta' });
    expect(await adaptador.consultar('sol-1')).toEqual({ ...TRABAJO, estado: 'ERROR', error: 'imagen corrupta' });
    expect(await adaptador.consultar('otra')).toBeNull();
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
    await expect(cola.encolar(TRABAJO)).rejects.toThrow(/Redis/);
    await expect(cola.consultar('sol-1')).rejects.toThrow(/Redis/);
    expect(Date.now() - inicio).toBeLessThan(4000);
    await cola.onModuleDestroy();
  }, 10_000);
});
