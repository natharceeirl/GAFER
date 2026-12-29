import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OutboxQueue, MemoryOutboxStorage, ErrorPersistenciaLocal, PermisoDenegadoError } from './outbox';
import { OperacionSync } from '@gafer/contracts';

import { limpiarEventosLog } from '../log';

// Los avisos de diagnóstico van al logger (silencioso fuera de __DEV__): se vacía entre pruebas.
beforeEach(() => {
  limpiarEventosLog();
});

describe('OutboxQueue (Móvil Offline-First con sync.v1 - GAP-05)', () => {
  const dummyOperacion: OperacionSync = {
    operationId: '11111111-1111-1111-1111-111111111111',
    tipo: 'REGISTRO_ESTACION',
    agregadoId: '22222222-2222-2222-2222-222222222222',
    actorId: '33333333-3333-3333-3333-333333333333',
    clienteTimestamp: '2026-09-20T18:00:00.000Z',
    payload: { numeroEstacion: 1, huboConsumo: true },
  };

  it('encola operaciones con contrato sync.v1 y estado no sincronizado', async () => {
    const storage = new MemoryOutboxStorage();
    const queue = new OutboxQueue(storage);
    const op = await queue.encolar(dummyOperacion);

    expect(op.operacion.operationId).toBe('11111111-1111-1111-1111-111111111111');
    expect(op.sincronizado).toBe(false);
    expect(queue.obtenerPendientes()).toHaveLength(1);
  });

  it('persiste la cola en storage y la recupera al inicializar', async () => {
    const storage = new MemoryOutboxStorage();
    const queue1 = new OutboxQueue(storage);
    await queue1.encolar(dummyOperacion);

    const queue2 = new OutboxQueue(storage);
    await queue2.inicializar();
    expect(queue2.obtenerPendientes()).toHaveLength(1);
    expect(queue2.obtenerPendientes()[0].operacion.operationId).toBe(dummyOperacion.operationId);
  });

  it('envia un lote al servidor y limpia las operaciones confirmadas', async () => {
    const storage = new MemoryOutboxStorage();
    const queue = new OutboxQueue(storage);
    await queue.encolar(dummyOperacion);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        inspeccionId: dummyOperacion.agregadoId,
        procesadas: [dummyOperacion.operationId],
        omitidasIdempotentes: [],
        conflictos: [],
        serverReceivedAt: '2026-09-20T18:00:01.000Z',
      }),
    });

    const resultado = await queue.enviarLote(
      'http://localhost:3000',
      dummyOperacion.agregadoId,
      mockFetch as any,
    );

    expect(resultado).not.toBeNull();
    expect(resultado?.procesadas).toContain(dummyOperacion.operationId);
    expect(queue.obtenerPendientes()).toHaveLength(0);
  });

  it('incrementa intentos y persiste error cuando la peticion falla', async () => {
    const storage = new MemoryOutboxStorage();
    const queue = new OutboxQueue(storage);
    await queue.encolar(dummyOperacion);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
    });

    const resultado = await queue.enviarLote(
      'http://localhost:3000',
      dummyOperacion.agregadoId,
      mockFetch as any,
    );

    expect(resultado).toBeNull();
    const pendientes = queue.obtenerPendientes();
    expect(pendientes).toHaveLength(1);
    expect(pendientes[0].intentos).toBe(1);
    expect(pendientes[0].ultimoError).toContain('HTTP 500');
  });

  describe('OutboxQueue con persistencia nativa SQLite (Guía Rev 2 §6.1)', () => {
    it('persiste operaciones en sync_outbox con los 18 campos y sobrevive al reinicio de la app', async () => {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);

      const queue1 = new OutboxQueue(db);
      await queue1.encolar(dummyOperacion, {
        deviceId: 'terminal-android-01',
        aggregateType: 'INSPECCION',
        aggregateSeq: 1,
        priority: 'HIGH',
      });

      // Verificar directamente en SQLite que se guardó en la tabla sync_outbox
      const fila = await db.getFirstAsync<{
        operation_id: string;
        device_id: string;
        user_id: string;
        status: string;
        priority: string;
      }>('SELECT * FROM sync_outbox WHERE operation_id = ?;', [dummyOperacion.operationId]);

      expect(fila).not.toBeNull();
      expect(fila?.operation_id).toBe(dummyOperacion.operationId);
      expect(fila?.device_id).toBe('terminal-android-01');
      expect(fila?.user_id).toBe(dummyOperacion.actorId);
      expect(fila?.status).toBe('PENDING');
      expect(fila?.priority).toBe('HIGH');

      // Simular reinicio de la aplicación (crear nueva cola leyendo desde la base de datos)
      const queue2 = new OutboxQueue(db);
      await queue2.inicializar();
      const pendientes = queue2.obtenerPendientes();

      expect(pendientes).toHaveLength(1);
      expect(pendientes[0].operacion.operationId).toBe(dummyOperacion.operationId);
      expect(pendientes[0].operacion.tipo).toBe('REGISTRO_ESTACION');
      expect(pendientes[0].sincronizado).toBe(false);
    });

    it('actualiza estado a SYNCED en SQLite y limpia operaciones tras envio exitoso', async () => {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);

      const queue = new OutboxQueue(db);
      await queue.encolar(dummyOperacion);

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          inspeccionId: dummyOperacion.agregadoId,
          procesadas: [dummyOperacion.operationId],
          omitidasIdempotentes: [],
          conflictos: [],
          serverReceivedAt: '2026-09-20T18:00:01.000Z',
        }),
      });

      await queue.enviarLote('http://localhost:3000', dummyOperacion.agregadoId, mockFetch as any);

      // Debe haberse eliminado de sync_outbox por limpieza de confirmados (comprobación más abajo)
      const fila = await db.getFirstAsync('SELECT * FROM sync_outbox WHERE operation_id = ?;', [
        dummyOperacion.operationId,
      ]);
      expect(fila).toBeNull();
      expect(queue.obtenerPendientes()).toHaveLength(0);
    });
  });

  describe('orden de envío (hallazgo 4 del PR #29)', () => {
    const inspeccionA = '22222222-2222-2222-2222-22222222aaaa';
    const inspeccionB = '22222222-2222-2222-2222-22222222bbbb';

    function op(n: number, agregadoId: string): OperacionSync {
      return {
        ...dummyOperacion,
        operationId: `11111111-1111-1111-1111-${String(n).padStart(12, '0')}`,
        agregadoId,
        payload: { numeroEstacion: n, huboConsumo: false },
      };
    }

    async function crearCola() {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);
      return { db, queue: new OutboxQueue(db) };
    }

    function respuestaOk(procesadas: string[], inspeccionId: string) {
      return vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          inspeccionId,
          procesadas,
          omitidasIdempotentes: [],
          conflictos: [],
          serverReceivedAt: '2026-09-20T18:00:01.000Z',
        }),
      });
    }

    it('numera la secuencia por inspección, no por el total de la cola', async () => {
      const { queue } = await crearCola();
      const a1 = await queue.encolar(op(1, inspeccionA));
      const b1 = await queue.encolar(op(2, inspeccionB));
      const a2 = await queue.encolar(op(3, inspeccionA));

      expect([a1.aggregateSeq, a2.aggregateSeq]).toEqual([1, 2]);
      expect(b1.aggregateSeq).toBe(1);
    });

    it('operaciones de distinto tipo sobre la misma inspección comparten la secuencia y el orden', async () => {
      const { queue } = await crearCola();
      const estacion = await queue.encolar(op(1, inspeccionA), {
        aggregateType: 'ESTACION_CONTROL',
        priority: 'NORMAL',
      });
      const acta = await queue.encolar(op(2, inspeccionA), {
        aggregateType: 'SERVICIO_DRT',
        priority: 'HIGH',
      });

      expect(estacion.aggregateSeq).toBe(1);
      expect(acta.aggregateSeq).toBe(2);

      const fetchMock = respuestaOk([], inspeccionA);
      await queue.enviarLote('http://api', inspeccionA, fetchMock as any);
      const cuerpo = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(cuerpo.operaciones.map((o: OperacionSync) => o.payload.numeroEstacion)).toEqual([1, 2]);
    });

    it('la secuencia no retrocede tras limpiar las sincronizadas ni al reiniciar la app', async () => {
      const { db, queue } = await crearCola();
      await queue.encolar(op(1, inspeccionA));
      await queue.encolar(op(2, inspeccionA));
      await queue.encolar(op(3, inspeccionA));

      // Se sincronizan y limpian las tres: la tabla y la cola en memoria quedan vacías.
      await queue.enviarLote('http://api', inspeccionA, respuestaOk(
        [op(1, inspeccionA), op(2, inspeccionA), op(3, inspeccionA)].map((o) => o.operationId),
        inspeccionA,
      ) as any);
      expect(queue.obtenerPendientes()).toHaveLength(0);

      const cuarta = await queue.encolar(op(4, inspeccionA));
      expect(cuarta.aggregateSeq).toBe(4);

      // Reinicio: una cola nueva sobre la misma base sigue la numeración.
      const reiniciada = new OutboxQueue(db);
      await reiniciada.inicializar();
      const quinta = await reiniciada.encolar(op(5, inspeccionA));
      expect(quinta.aggregateSeq).toBe(5);
    });

    it('tras reiniciar la app envía las operaciones de una inspección en orden de secuencia', async () => {
      const { db, queue } = await crearCola();
      await queue.encolar(op(1, inspeccionA), { priority: 'NORMAL' });
      await queue.encolar(op(2, inspeccionA), { priority: 'CRITICAL' });
      await queue.encolar(op(3, inspeccionA), { priority: 'HIGH' });

      const reiniciada = new OutboxQueue(db);
      await reiniciada.inicializar();
      const fetchMock = respuestaOk([], inspeccionA);
      await reiniciada.enviarLote('http://api', inspeccionA, fetchMock as any);

      const cuerpo = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(cuerpo.operaciones.map((o: OperacionSync) => o.payload.numeroEstacion)).toEqual([
        1, 2, 3,
      ]);
    });

    it('encolar dos veces la misma operación no la duplica ni cambia su secuencia', async () => {
      const { db, queue } = await crearCola();
      const primera = await queue.encolar(op(1, inspeccionA));
      const repetida = await queue.encolar(op(1, inspeccionA));

      // Otra instancia (p. ej. tras reinicio sin inicializar) tampoco la duplica.
      const otra = new OutboxQueue(db);
      const desdeOtra = await otra.encolar(op(1, inspeccionA));

      expect(repetida.aggregateSeq).toBe(primera.aggregateSeq);
      expect(desdeOtra.aggregateSeq).toBe(primera.aggregateSeq);
      const filas = await db.getAllAsync('SELECT * FROM sync_outbox;');
      expect(filas).toHaveLength(1);
    });
  });

  describe('consistencia memoria vs SQLite ante errores de escritura (F5)', () => {
    it('marcarSincronizadas no muta la cola en memoria si falla la transacción SQLite', async () => {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);

      const queue = new OutboxQueue(db);
      await queue.encolar(dummyOperacion);

      const spyTx = vi
        .spyOn(db, 'withExclusiveTransactionAsync')
        .mockRejectedValueOnce(new Error('SQLITE_FULL'));

      await expect(queue.marcarSincronizadas([dummyOperacion.operationId])).rejects.toThrow(
        'SQLITE_FULL',
      );
      spyTx.mockRestore();

      // La operación sigue pendiente tanto en memoria como en SQLite.
      expect(queue.obtenerPendientes()).toHaveLength(1);
      expect(queue.obtenerPendientes()[0].sincronizado).toBe(false);
      const fila = await db.getFirstAsync<{ status: string }>(
        'SELECT status FROM sync_outbox WHERE operation_id = ?;',
        [dummyOperacion.operationId],
      );
      expect(fila?.status).toBe('PENDING');
    });

    it('limpiarSincronizados no descarta la cola en memoria si falla el DELETE en SQLite', async () => {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);

      const queue = new OutboxQueue(db);
      await queue.encolar(dummyOperacion);
      await queue.marcarSincronizadas([dummyOperacion.operationId]);

      const spyTx = vi
        .spyOn(db, 'withExclusiveTransactionAsync')
        .mockRejectedValueOnce(new Error('SQLITE_IOERR'));

      await expect(queue.limpiarSincronizados()).rejects.toThrow('SQLITE_IOERR');
      spyTx.mockRestore();

      // La fila sigue en SQLite y en la cola en memoria (encolar devuelve el registro en memoria sin tocar SQLite).
      const spyEncolarTx = vi.spyOn(db, 'withExclusiveTransactionAsync');
      const enMemoria = await queue.encolar(dummyOperacion);
      expect(spyEncolarTx).not.toHaveBeenCalled();
      expect(enMemoria.sincronizado).toBe(true);
      spyEncolarTx.mockRestore();

      const fila = await db.getFirstAsync<{ status: string }>(
        'SELECT status FROM sync_outbox WHERE operation_id = ?;',
        [dummyOperacion.operationId],
      );
      expect(fila?.status).toBe('SYNCED');
    });
  });

  describe('manejo de rechazo 409 y errores transitorios (PR37-F2)', () => {
    it('en modo OutboxStorage marca rechazado ante HTTP 409, no reenvía en la misma sesión ni tras reiniciar', async () => {
      const storage = new MemoryOutboxStorage();
      const queue = new OutboxQueue(storage);
      await queue.encolar(dummyOperacion);

      const mockFetch409 = vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        statusText: 'Conflict',
        json: async () => ({ message: 'La inspección está cerrada (Sección 8.2)' }),
      });

      const res1 = await queue.enviarLote('http://localhost:3000', dummyOperacion.agregadoId, mockFetch409 as any);
      expect(res1).toBeNull();
      expect(queue.obtenerPendientes()).toHaveLength(0);
      expect(queue.obtenerRechazadas()).toHaveLength(1);

      // Segundo envío en la misma sesión: no debe volver a llamar a fetch
      await queue.enviarLote('http://localhost:3000', dummyOperacion.agregadoId, mockFetch409 as any);
      expect(mockFetch409).toHaveBeenCalledTimes(1);

      // Tras reinicio desde OutboxStorage: sigue sin aparecer en pendientes ni reenviarse
      const queueReiniciada = new OutboxQueue(storage);
      await queueReiniciada.inicializar();
      expect(queueReiniciada.obtenerPendientes()).toHaveLength(0);
      expect(queueReiniciada.obtenerRechazadas()).toHaveLength(1);
      await queueReiniciada.enviarLote('http://localhost:3000', dummyOperacion.agregadoId, mockFetch409 as any);
      expect(mockFetch409).toHaveBeenCalledTimes(1);
    });

    it('un HTTP 500 cuyo mensaje contiene "cerrada" se mantiene pendiente para reintento y no se rechaza', async () => {
      const storage = new MemoryOutboxStorage();
      const queue = new OutboxQueue(storage);
      await queue.encolar(dummyOperacion);

      const mockFetch500 = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => ({ message: 'Error transitorio: conexión cerrada por el upstream' }),
      });

      await queue.enviarLote('http://localhost:3000', dummyOperacion.agregadoId, mockFetch500 as any);
      expect(queue.obtenerPendientes()).toHaveLength(1);
      expect(queue.obtenerRechazadas()).toHaveLength(0);
    });
  });

  describe('construcción sin destino explícito', () => {
    it('lanza un error claro si la base de datos no fue inicializada, en vez de operar solo en memoria', async () => {
      const { cerrarBaseDeDatos } = await import('./sqlite');
      await cerrarBaseDeDatos();

      expect(() => new OutboxQueue()).toThrow(/inicializarBaseDeDatos/);
    });
  });

  describe('enviarLote separa errores de red de fallos de persistencia local', () => {
    const agregadoId = dummyOperacion.agregadoId;

    async function crearColaConOperacion() {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);
      const queue = new OutboxQueue(db);
      await queue.encolar(dummyOperacion);
      return { db, queue };
    }

    async function intentosEnDb(db: { getFirstAsync: <T>(sql: string, p?: unknown[]) => Promise<T | null> }) {
      const fila = await db.getFirstAsync<{ attempt_count: number }>(
        'SELECT attempt_count FROM sync_outbox WHERE operation_id = ?;',
        [dummyOperacion.operationId],
      );
      return fila?.attempt_count;
    }

    it('un fallo SQLite tras una respuesta exitosa no cuenta como intento fallido y se informa distinto', async () => {
      const { db, queue } = await crearColaConOperacion();
      const fetchFn = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          inspeccionId: agregadoId,
          procesadas: [dummyOperacion.operationId],
          omitidasIdempotentes: [],
          conflictos: [],
          serverReceivedAt: '2026-09-20T18:00:01.000Z',
        }),
      });
      vi.spyOn(db, 'withExclusiveTransactionAsync').mockRejectedValueOnce(new Error('SQLITE_FULL'));

      await expect(queue.enviarLote('http://api', agregadoId, fetchFn)).rejects.toBeInstanceOf(
        ErrorPersistenciaLocal,
      );

      expect(queue.obtenerPendientes()[0].intentos).toBe(0);
      expect(await intentosEnDb(db)).toBe(0);
    });

    it('si falla el UPDATE de intentos no muta la memoria y lo informa como fallo local', async () => {
      const { db, queue } = await crearColaConOperacion();
      const fetchFn = vi.fn().mockRejectedValue(new Error('Network request failed'));
      vi.spyOn(db, 'withExclusiveTransactionAsync').mockRejectedValueOnce(new Error('SQLITE_IOERR'));

      await expect(queue.enviarLote('http://api', agregadoId, fetchFn)).rejects.toBeInstanceOf(
        ErrorPersistenciaLocal,
      );

      expect(queue.obtenerPendientes()[0].intentos).toBe(0);
      expect(queue.obtenerPendientes()[0].ultimoError).toBeUndefined();
    });

    it('un error de red sigue sumando un intento en SQLite y memoria y devuelve null', async () => {
      const { db, queue } = await crearColaConOperacion();
      const fetchFn = vi.fn().mockRejectedValue(new Error('Network request failed'));

      expect(await queue.enviarLote('http://api', agregadoId, fetchFn)).toBeNull();

      expect(queue.obtenerPendientes()[0].intentos).toBe(1);
      expect(queue.obtenerPendientes()[0].ultimoError).toBe('Sin conexión con el servidor. Verifique su red.');
      expect(await intentosEnDb(db)).toBe(1);
    });

    it('persiste el backoff hasta 300 s, conserva el orden y permite un reintento manual inmediato', async () => {
      const { db, queue } = await crearColaConOperacion();
      const send = vi.fn().mockRejectedValue(new Error('sin conexión'));
      const posterior = { ...dummyOperacion, operationId: '11111111-1111-4111-8111-111111111099' };
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        await queue.enviarLote('http://api', agregadoId, send);
        await queue.encolar(posterior);
        const reabierta = new OutboxQueue(db);
        await reabierta.inicializar();
        await reabierta.enviarLote('http://api', agregadoId, send);
        expect(send).toHaveBeenCalledTimes(1);
        expect(reabierta.obtenerPendientes()).toHaveLength(2);

        for (const [intento, demora] of [5, 15, 45, 120, 300, 300].entries()) {
          const fila = await db.getFirstAsync<{ next_retry_at: string }>(
            'SELECT next_retry_at FROM sync_outbox WHERE operation_id = ?;', [dummyOperacion.operationId],
          );
          expect(fila?.next_retry_at).toBe(new Date(Date.now() + demora * 1000).toISOString());
          if (intento === 5) break;
          vi.setSystemTime(new Date(fila!.next_retry_at));
          await reabierta.enviarLote('http://api', agregadoId, send);
        }

        expect(send).toHaveBeenCalledTimes(6);
        await reabierta.reintentarFallidas(agregadoId);
        await reabierta.enviarLote('http://api', agregadoId, send);
        expect(send).toHaveBeenCalledTimes(7);
      } finally {
        vi.useRealTimers();
        await db.closeAsync();
      }
    });
  });

  describe('operaciones que no se pueden reenviar (Rainherz #29)', () => {
    const insp = '22222222-2222-2222-2222-22222222cccc';
    const op = (n: number): OperacionSync => ({
      ...dummyOperacion,
      operationId: `11111111-1111-1111-1111-${String(n).padStart(12, '0')}`,
      agregadoId: insp,
      payload: { numeroEstacion: n, huboConsumo: false },
    });
    async function crearCola() {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);
      return { db, queue: new OutboxQueue(db) };
    }
    const estadoEnDb = async (db: any, id: string) =>
      (await db.getFirstAsync('SELECT status, last_error_message_sanitized AS error FROM sync_outbox WHERE operation_id = ?;', [id])) as
        | { status: string; error: string | null }
        | null;

    it('un rechazo permanente (422) aparta la operación con su motivo y no se reenvía', async () => {
      const { db, queue } = await crearCola();
      await queue.encolar(op(1));
      const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 422, statusText: 'Unprocessable' });
      await queue.enviarLote('http://api', insp, fetchMock as any);

      expect(queue.obtenerPendientes()).toHaveLength(0);
      expect(await estadoEnDb(db, op(1).operationId)).toEqual({ status: 'FAILED', error: 'Unprocessable. Avise a su supervisor y toque Reintentar cuando lo resuelva.' });
      expect(await queue.enviarLote('http://api', insp, fetchMock as any)).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('un error del servidor (503) sigue como pendiente para reintentar', async () => {
      const { queue } = await crearCola();
      await queue.encolar(op(1));
      const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503, statusText: 'Unavailable' });
      await queue.enviarLote('http://api', insp, fetchMock as any);
      expect(queue.obtenerPendientes()).toHaveLength(1);
    });

    it('un conflicto que reporta el servidor se cierra y no se reenvía', async () => {
      const { db, queue } = await crearCola();
      await queue.encolar(op(1));
      await queue.encolar(op(2));
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          inspeccionId: insp,
          procesadas: [op(1).operationId],
          omitidasIdempotentes: [],
          conflictos: [{ operationId: op(2).operationId, motivo: 'Prevalece actualización más reciente' }],
          serverReceivedAt: '2026-09-20T18:00:01.000Z',
        }),
      });
      await queue.enviarLote('http://api', insp, fetchMock as any);
      expect(queue.obtenerPendientes()).toHaveLength(0);
      expect((await estadoEnDb(db, op(2).operationId))?.status).toBe('CONFLICT');
    });

    it('un payload_json corrupto no se envía como {}: se aparta con su error', async () => {
      const { db, queue } = await crearCola();
      await queue.encolar(op(1));
      await queue.encolar(op(2));
      await db.runAsync('UPDATE sync_outbox SET payload_json = ? WHERE operation_id = ?;', ['{no es json', op(1).operationId]);

      const reabierta = new OutboxQueue(db);
      await reabierta.inicializar();
      expect(reabierta.obtenerPendientes().map((r) => r.operacion.operationId)).toEqual([op(2).operationId]);
      const fila = await estadoEnDb(db, op(1).operationId);
      expect(fila?.status).toBe('FAILED');
      expect(fila?.error).toMatch(/corrupto/);
    });
  });

  describe('lotes por tamaño, rechazos aislados y reintento manual (robustez de sincronización)', () => {
    const insp = '22222222-2222-2222-2222-22222222dddd';
    const op = (n: number, extra: Record<string, unknown> = {}): OperacionSync => ({
      ...dummyOperacion,
      operationId: `11111111-1111-1111-1111-${String(n).padStart(12, '0')}`,
      agregadoId: insp,
      payload: { numeroEstacion: n, huboConsumo: false, ...extra },
    });
    async function crearCola() {
      const { MemorySqliteAdapter, ejecutarMigraciones } = await import('./sqlite');
      const db = new MemorySqliteAdapter();
      await ejecutarMigraciones(db);
      return { db, queue: new OutboxQueue(db) };
    }
    const estadoEnDb = async (db: any, id: string) =>
      (await db.getFirstAsync('SELECT status, last_error_code AS codigo FROM sync_outbox WHERE operation_id = ?;', [id])) as
        | { status: string; codigo: string | null }
        | null;
    const idsDelCuerpo = (init: { body: string }) =>
      (JSON.parse(init.body).operaciones as OperacionSync[]).map((o) => o.operationId);
    const ok = (ids: string[]) => ({
      ok: true,
      status: 201,
      json: async () => ({
        inspeccionId: insp,
        procesadas: ids,
        omitidasIdempotentes: [],
        conflictos: [],
        serverReceivedAt: '2026-09-20T18:00:01.000Z',
      }),
    });
    const rechazo = (status: number, message = 'rechazado') => ({
      ok: false,
      status,
      statusText: String(status),
      json: async () => ({ message }),
    });

    it('parte el lote por tamaño, en orden, sin pasar el límite por pedido', async () => {
      const { queue } = await crearCola();
      const firma = 'data:image/png;base64,' + 'A'.repeat(400);
      for (let n = 1; n <= 6; n++) await queue.encolar(op(n, { firma }));
      const fetchMock = vi.fn(async (_url: string, init: { body: string }) => ok(idsDelCuerpo(init)));

      const respuesta = await queue.enviarLote('http://api', insp, fetchMock as any, undefined, { limiteBytes: 1200 });

      expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
      for (const [, init] of fetchMock.mock.calls) expect(init.body.length).toBeLessThanOrEqual(1200);
      const enviados = fetchMock.mock.calls.flatMap(([, init]) => idsDelCuerpo(init));
      expect(enviados).toEqual([1, 2, 3, 4, 5, 6].map((n) => op(n).operationId));
      expect(respuesta?.procesadas).toHaveLength(6);
      expect(queue.obtenerPendientes()).toHaveLength(0);
    });

    it('un 413 achica el tramo y reintenta: ninguna operación queda FAILED si cada una cabe sola', async () => {
      const { db, queue } = await crearCola();
      for (let n = 1; n <= 4; n++) await queue.encolar(op(n));
      const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
        const ids = idsDelCuerpo(init);
        return ids.length > 1 ? rechazo(413, 'Payload Too Large') : ok(ids);
      });

      const respuesta = await queue.enviarLote('http://api', insp, fetchMock as any);

      expect(respuesta?.procesadas).toEqual([1, 2, 3, 4].map((n) => op(n).operationId));
      expect(queue.obtenerPendientes()).toHaveLength(0);
      expect(await estadoEnDb(db, op(1).operationId)).toBeNull();
    });

    it('un rechazo de validación (400) aísla la operación inválida: las válidas llegan, solo esa queda FAILED', async () => {
      const { db, queue } = await crearCola();
      for (let n = 1; n <= 5; n++) await queue.encolar(op(n));
      const mala = op(3).operationId;
      const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
        const ids = idsDelCuerpo(init);
        return ids.includes(mala) ? rechazo(400, 'payload inválido') : ok(ids);
      });

      const respuesta = await queue.enviarLote('http://api', insp, fetchMock as any);

      expect(respuesta?.procesadas).toEqual([1, 2, 4, 5].map((n) => op(n).operationId));
      expect(await estadoEnDb(db, mala)).toEqual({ status: 'FAILED', codigo: 'RECHAZO_VALIDACION' });
      expect(await queue.contarRechazadas(insp)).toBe(1);
      expect(queue.obtenerPendientes()).toHaveLength(0);
    });

    it('una operación aislada como FAILED retiene las posteriores de la misma estación (DEPENDE_DE_FALLIDA); las de otras estaciones siguen', async () => {
      const { db, queue } = await crearCola();
      const est = (n: number, numero: number, tipo: OperacionSync['tipo']): OperacionSync => ({
        ...op(n),
        tipo,
        payload: { numeroEstacion: numero, huboConsumo: false },
      });
      await queue.encolar(est(1, 7, 'REGISTRO_ESTACION'));
      await queue.encolar(est(2, 8, 'REGISTRO_ESTACION'));
      await queue.encolar(est(3, 7, 'ACTUALIZACION_ESTACION'));
      await queue.encolar(est(4, 9, 'REGISTRO_ESTACION'));
      const mala = op(1).operationId;
      const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
        const ids = idsDelCuerpo(init);
        return ids.includes(mala) ? rechazo(422, 'estación inválida') : ok(ids);
      });

      const respuesta = await queue.enviarLote('http://api', insp, fetchMock as any);

      const enviados = new Set(fetchMock.mock.calls.flatMap(([, init]) => idsDelCuerpo(init)));
      expect(respuesta?.procesadas).toEqual([op(2).operationId, op(4).operationId]);
      expect(await estadoEnDb(db, mala)).toEqual({ status: 'FAILED', codigo: 'RECHAZO_VALIDACION' });
      expect(await estadoEnDb(db, op(3).operationId)).toEqual({ status: 'FAILED', codigo: 'DEPENDE_DE_FALLIDA' });
      expect(queue.obtenerPendientes()).toHaveLength(0);
      // La retenida nunca se envió sola tras aislar la fallida.
      const pedidosConLaRetenida = fetchMock.mock.calls.filter(([, init]) => idsDelCuerpo(init).includes(op(3).operationId));
      for (const [, init] of pedidosConLaRetenida) expect(idsDelCuerpo(init)).toContain(mala);
      expect(enviados.has(op(3).operationId)).toBe(true);
    });

    it('un acta DRT rechazada retiene las actas DRT posteriores del servicio y Reintentar las reenvía en el orden original', async () => {
      const { db, queue } = await crearCola();
      const drt = (n: number): OperacionSync => ({ ...op(n), tipo: 'REGISTRO_SERVICIO_DRT', payload: { version: n } });
      await queue.encolar(drt(1));
      await queue.encolar(op(2));
      await queue.encolar(drt(3));
      let rechazar = true;
      const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
        const ids = idsDelCuerpo(init);
        return rechazar && ids.includes(drt(1).operationId) ? rechazo(400, 'acta inválida') : ok(ids);
      });

      await queue.enviarLote('http://api', insp, fetchMock as any);

      expect(await estadoEnDb(db, drt(1).operationId)).toEqual({ status: 'FAILED', codigo: 'RECHAZO_VALIDACION' });
      expect(await estadoEnDb(db, drt(3).operationId)).toEqual({ status: 'FAILED', codigo: 'DEPENDE_DE_FALLIDA' });
      expect(await estadoEnDb(db, op(2).operationId)).toBeNull();

      // Un acta nueva registrada después tampoco se adelanta a la fallida en una pasada posterior.
      await queue.encolar(drt(5));
      fetchMock.mockClear();
      await queue.enviarLote('http://api', insp, fetchMock as any);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(await estadoEnDb(db, drt(5).operationId)).toEqual({ status: 'FAILED', codigo: 'DEPENDE_DE_FALLIDA' });

      rechazar = false;
      expect(await queue.reintentarFallidas(insp)).toBe(3);
      fetchMock.mockClear();
      await queue.enviarLote('http://api', insp, fetchMock as any);
      const enviados = fetchMock.mock.calls.flatMap(([, init]) => idsDelCuerpo(init));
      expect(enviados).toEqual([drt(1), drt(3), drt(5)].map((o) => o.operationId));
      expect(await queue.contarFallidas(insp)).toBe(0);
    });

    it('un 403 aparta las operaciones como SIN_PERMISO (sin borrarlas) y avisa con un error propio, sin reintentar en bucle', async () => {
      const { db, queue } = await crearCola();
      await queue.encolar(op(1));
      await queue.encolar(op(2));
      const fetchMock = vi.fn().mockResolvedValue(rechazo(403, 'No participa en esta inspección'));

      await expect(queue.enviarLote('http://api', insp, fetchMock as any)).rejects.toBeInstanceOf(PermisoDenegadoError);

      expect(queue.obtenerPendientes()).toHaveLength(0);
      expect(await estadoEnDb(db, op(1).operationId)).toEqual({ status: 'FAILED', codigo: 'SIN_PERMISO' });
      expect(await estadoEnDb(db, op(2).operationId)).toEqual({ status: 'FAILED', codigo: 'SIN_PERMISO' });
      expect(await queue.enviarLote('http://api', insp, fetchMock as any)).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('reintentarFallidas devuelve las FAILED a la cola (de un servicio o de todos) y se vuelven a enviar', async () => {
      const { db, queue } = await crearCola();
      await queue.encolar(op(1));
      await queue.encolar({ ...op(2), agregadoId: 'otro-servicio' });
      await queue.apartarPendientes(insp, 'motivo', 'SIN_PERMISO');
      await queue.apartarPendientes('otro-servicio', 'motivo', 'SIN_PERMISO');
      expect(queue.obtenerPendientes()).toHaveLength(0);

      expect(await queue.reintentarFallidas(insp)).toBe(1);
      expect(queue.obtenerPendientes().map((r) => r.operacion.operationId)).toEqual([op(1).operationId]);
      expect(await estadoEnDb(db, op(1).operationId)).toEqual({ status: 'PENDING', codigo: null });
      expect(await queue.contarRechazadas(insp)).toBe(0);

      expect(await queue.reintentarFallidas()).toBe(1);
      expect(queue.obtenerPendientes()).toHaveLength(2);
      expect(await queue.contarFallidas()).toBe(0);
    });

    it('un error transitorio en un tramo detiene el envío en orden: lo anterior queda enviado y lo demás pendiente', async () => {
      const { queue } = await crearCola();
      for (let n = 1; n <= 4; n++) await queue.encolar(op(n));
      let llamadas = 0;
      const fetchMock = vi.fn(async (_url: string, init: { body: string }) => {
        llamadas += 1;
        return llamadas === 1 ? ok(idsDelCuerpo(init)) : rechazo(503, 'Unavailable');
      });

      await queue.enviarLote('http://api', insp, fetchMock as any, undefined, { limiteBytes: 450 });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const primeros = idsDelCuerpo(fetchMock.mock.calls[0][1]);
      expect(primeros.length).toBeGreaterThan(0);
      expect(queue.obtenerPendientes().map((r) => r.operacion.operationId)).toEqual(
        [1, 2, 3, 4].map((n) => op(n).operationId).filter((id) => !primeros.includes(id)),
      );
    });
  });
});
