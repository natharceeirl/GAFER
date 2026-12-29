import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { useSincronizacionStore } from './use-sincronizacion-store';
import { useBorradorStore } from './use-borrador-store';
import { useAuthStore } from '../../auth/model/use-auth-store';
import { ApiError } from '../../../shared/api/api-client';

const SERVICIO = '11111111-2222-4333-8444-555555555555';
const INSPECCION = '99999999-8888-4777-8666-555555555555';
const ACTOR = '33333333-3333-4000-8000-000000000001';
const OTRO_ACTOR = '33333333-3333-4000-8000-000000000002';

function iniciarSesion(actorId: string, token: string) {
  useAuthStore.setState({ usuario: { id: actorId } as never, token, estado: 'AUTENTICADO' });
}

function operacion(actorId: string, numero: number) {
  return {
    operationId: `aaaaaaaa-aaaa-4aaa-8aaa-${String(numero).padStart(12, '0')}`,
    tipo: 'REGISTRO_ESTACION' as const,
    agregadoId: SERVICIO,
    actorId,
    clienteTimestamp: '2026-11-30T10:00:00.000Z',
    payload: { numeroEstacion: numero, huboConsumo: false },
  };
}

import { limpiarEventosLog } from '../../../shared/log';

// Los avisos de diagnóstico van al logger (silencioso fuera de __DEV__): se vacía entre pruebas.
beforeEach(() => {
  limpiarEventosLog();
});

describe('useSincronizacionStore', () => {
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    useSincronizacionStore.setState({ sincronizando: false, resultados: {}, ultimaPasada: null });
    useBorradorStore.setState({ colaEnvioPendiente: true });
  });
  afterEach(async () => {
    useAuthStore.setState({ usuario: null, token: null, estado: 'NO_AUTENTICADO' });
    await cerrarBaseDeDatos();
  });

  it('usa el registro de envíos por defecto: cierra en el servidor lo que quedó pendiente de cerrar', async () => {
    await new EnviosServicioRepository().registrarSeccionFinalizada(SERVICIO, ACTOR, { quedanSeccionesAbiertas: false });
    const api = {
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(),
      subirAUrlPrefirmada: vi.fn(),
      cerrarInspeccion: vi.fn(async () => ({ estado: 'CERRADO', yaEstabaCerrada: false })),
    };
    const fs = new MemoryFilesystemAdapter();
    const outbox = new OutboxQueue();
    await outbox.inicializar();

    await useSincronizacionStore.getState().sincronizarAhora({
      token: 'tok',
      usuarioId: ACTOR,
      deps: { api, outbox, fs, archivos: new ArchivosLocalRepository(undefined, fs), apiUrl: 'http://api.test' },
    });

    expect(api.cerrarInspeccion).toHaveBeenCalledWith(INSPECCION, 'tok', null);
    expect(useSincronizacionStore.getState().resultados[SERVICIO]?.estado).toBe('CERRADO');
    expect(useBorradorStore.getState().colaEnvioPendiente).toBe(false);
  });

  it('envía el cierre pendiente que la actualización de la app dejó sin técnico (migración v10)', async () => {
    const { obtenerBaseDeDatos } = await import('../../../shared/db/sqlite');
    await obtenerBaseDeDatos().runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, actualizado_en) VALUES (?, '', 'PENDIENTE', ?);`,
      [SERVICIO, '2026-11-30T10:00:00.000Z'],
    );
    const api = {
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(),
      subirAUrlPrefirmada: vi.fn(),
      cerrarInspeccion: vi.fn(async () => ({ estado: 'CERRADO', yaEstabaCerrada: false })),
    };
    const fs = new MemoryFilesystemAdapter();
    const outbox = new OutboxQueue();
    await outbox.inicializar();

    await useSincronizacionStore.getState().sincronizarAhora({
      token: 'tok',
      usuarioId: ACTOR,
      deps: { api, outbox, fs, archivos: new ArchivosLocalRepository(undefined, fs), apiUrl: 'http://api.test' },
    });

    expect(api.cerrarInspeccion).toHaveBeenCalledWith(INSPECCION, 'tok', null);
  });

  it('marca que no hubo conexión cuando no hay nada que enviar y el servidor no respondió', async () => {
    const fs = new MemoryFilesystemAdapter();
    const pasada = async (responde: boolean) => {
      const obtener = vi.fn(async () => {
        if (!responde) throw new Error('sin red');
        return [];
      });
      const api = { asegurarInspeccion: vi.fn(), solicitarUrlSubida: vi.fn(), subirAUrlPrefirmada: vi.fn(), obtenerCatalogosTexto: obtener };
      const outbox = new OutboxQueue();
      await outbox.inicializar();
      await useSincronizacionStore.getState().sincronizarAhora({
        token: 'tok', usuarioId: ACTOR, catalogosRepo: { guardar: vi.fn(async () => undefined) },
        deps: { api, outbox, fs, archivos: new ArchivosLocalRepository(undefined, fs), apiUrl: 'http://api.test' },
      });
      return useSincronizacionStore.getState().sinConexion;
    };
    expect(await pasada(false)).toBe(true);
    expect(await pasada(true)).toBe(false);
  });

  it('descarga los catálogos de texto y la configuración del formulario en cada pasada, aunque no haya nada que enviar', async () => {
    const catalogos = [{ id: 'hallazgos' as const, titulo: 'Hallazgos', items: ['H1'] }];
    const api = {
      asegurarInspeccion: vi.fn(),
      solicitarUrlSubida: vi.fn(),
      subirAUrlPrefirmada: vi.fn(),
      obtenerCatalogosTexto: vi.fn(async () => catalogos),
      obtenerConfiguracionFormulario: vi.fn(async () => configuracion),
    };
    const configuracion = { etiquetas: [], camposPersonalizados: [] };
    const guardar = vi.fn(async () => undefined);
    const guardarConfiguracion = vi.fn(async () => undefined);
    const fs = new MemoryFilesystemAdapter();
    const outbox = new OutboxQueue();
    await outbox.inicializar();

    await useSincronizacionStore.getState().sincronizarAhora({
      token: 'tok',
      catalogosRepo: { guardar },
      configuracionRepo: { guardar: guardarConfiguracion },
      deps: { api, outbox, fs, archivos: new ArchivosLocalRepository(undefined, fs), apiUrl: 'http://api.test' },
    });

    expect(api.obtenerCatalogosTexto).toHaveBeenCalledWith('tok');
    expect(guardar).toHaveBeenCalledWith(catalogos);
    // §4.5, §13: etiquetas y campos personalizados también quedan para trabajar sin señal.
    expect(guardarConfiguracion).toHaveBeenCalledWith(configuracion);
  });

  it('reintentarFallidas devuelve a la cola lo apartado, sincroniza y actualiza el contador', async () => {
    iniciarSesion(ACTOR, 'tok');
    const outbox = new OutboxQueue(undefined, ACTOR);
    await outbox.inicializar();
    await outbox.encolar(operacion(ACTOR, 1));
    await outbox.apartarPendientes(SERVICIO, 'sin permiso', 'SIN_PERMISO');
    const colaAjena = new OutboxQueue(undefined, OTRO_ACTOR);
    await colaAjena.encolar(operacion(OTRO_ACTOR, 2));
    await colaAjena.apartarPendientes(SERVICIO, 'otro rechazo', 'SIN_PERMISO');
    await useSincronizacionStore.getState().refrescarFallidas();
    expect(useSincronizacionStore.getState().operacionesFallidas).toBe(1);

    const api = {
      asegurarInspeccion: vi.fn(async () => ({ id: INSPECCION, estado: 'BORRADOR' })),
      solicitarUrlSubida: vi.fn(),
      subirAUrlPrefirmada: vi.fn(),
    };
    const fetchFn = vi.fn(async (_url: string, init: { body: string }) => ({
      ok: true,
      status: 200,
      json: async () => ({
        inspeccionId: INSPECCION,
        procesadas: JSON.parse(init.body).operaciones.map((o: { operationId: string }) => o.operationId),
        omitidasIdempotentes: [],
        conflictos: [],
        serverReceivedAt: '2026-11-30T10:00:01.000Z',
      }),
    }));
    const fs = new MemoryFilesystemAdapter();

    await useSincronizacionStore.getState().reintentarFallidas({
      token: 'tok',
      deps: { api, fs, archivos: new ArchivosLocalRepository(undefined, fs), apiUrl: 'http://api.test', fetchFn: fetchFn as unknown as typeof fetch },
    }, SERVICIO);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(useSincronizacionStore.getState().resultados[SERVICIO]?.estado).toBe('SINCRONIZADO');
    expect(useSincronizacionStore.getState().operacionesFallidas).toBe(0);
    expect(await colaAjena.contarFallidas(SERVICIO)).toBe(1);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body).operaciones.map((o: { actorId: string }) => o.actorId)).toEqual([ACTOR]);
  });

  it('al cambiar de técnico conserva los datos y cierres del anterior sin enviarlos ni mostrar sus avisos', async () => {
    const colaAnterior = new OutboxQueue(undefined, ACTOR);
    const enviosAnterior = new EnviosServicioRepository(undefined, ACTOR);
    await colaAnterior.encolar(operacion(ACTOR, 1));
    await colaAnterior.apartarPendientes(SERVICIO, 'Visita asignada a otro técnico', 'SIN_PERMISO');
    await colaAnterior.encolar(operacion(ACTOR, 2));
    await enviosAnterior.registrarSeccionFinalizada(SERVICIO, ACTOR, { quedanSeccionesAbiertas: false });

    iniciarSesion(ACTOR, 'token-anterior');
    await useSincronizacionStore.getState().refrescarFallidas();
    expect(useSincronizacionStore.getState().rechazos[0]?.motivos).toEqual([
      'La visita está asignada a otro técnico. Avise a su supervisor; cuando se la asigne, toque Reintentar.',
    ]);
    useSincronizacionStore.setState({ resultados: { [SERVICIO]: { servicioId: SERVICIO, estado: 'SIN_PERMISO' } } });
    useAuthStore.setState({ usuario: null, token: null, estado: 'NO_AUTENTICADO' });
    iniciarSesion(OTRO_ACTOR, 'token-actual');

    const api = { asegurarInspeccion: vi.fn(), solicitarUrlSubida: vi.fn(), subirAUrlPrefirmada: vi.fn() };
    const deps = { api, fs: new MemoryFilesystemAdapter(), apiUrl: 'http://api.test' };
    await useSincronizacionStore.getState().sincronizarAhora({ token: 'token-actual', deps });
    expect(api.asegurarInspeccion).not.toHaveBeenCalled();
    expect(useSincronizacionStore.getState()).toMatchObject({ resultados: {}, rechazos: [], operacionesFallidas: 0 });
    expect(await colaAnterior.contarPendientes(SERVICIO)).toBe(1);
    expect(await enviosAnterior.listarCierresPendientes()).toEqual([SERVICIO]);

    iniciarSesion(ACTOR, 'token-nuevo');
    await useSincronizacionStore.getState().refrescarFallidas();
    expect(useSincronizacionStore.getState().rechazos[0]?.motivos).toEqual([
      'La visita está asignada a otro técnico. Avise a su supervisor; cuando se la asigne, toque Reintentar.',
    ]);
  });

  it('una respuesta anterior al cambio de sesión no vuelve a publicar el rechazo', async () => {
    iniciarSesion(ACTOR, 'token-anterior');
    const colaAnterior = new OutboxQueue(undefined, ACTOR);
    await colaAnterior.encolar(operacion(ACTOR, 1));
    let responder!: (respuesta: { id: string; estado: string }) => void;
    const respuesta = new Promise<{ id: string; estado: string }>((resolve) => { responder = resolve; });
    const api = {
      asegurarInspeccion: vi.fn(async () => {
        await respuesta;
        throw new ApiError('La visita está asignada a otro técnico', 403);
      }),
      solicitarUrlSubida: vi.fn(),
      subirAUrlPrefirmada: vi.fn(),
    };
    const deps = { api, fs: new MemoryFilesystemAdapter(), apiUrl: 'http://api.test' };
    const pasada = useSincronizacionStore.getState().sincronizarAhora({ token: 'token-anterior', deps });
    await vi.waitFor(() => expect(api.asegurarInspeccion).toHaveBeenCalledOnce());
    iniciarSesion(OTRO_ACTOR, 'token-actual');
    responder({ id: INSPECCION, estado: 'BORRADOR' });
    await pasada;
    expect(useSincronizacionStore.getState()).toMatchObject({ sincronizando: false, ultimaPasada: null, resultados: {}, rechazos: [] });
    expect(await colaAnterior.contarFallidas(SERVICIO)).toBe(1);
  });

  it('libera el bloqueo al vencer el plazo de un tramo y permite volver a sincronizar', async () => {
    iniciarSesion(ACTOR, 'token');
    const outbox = new OutboxQueue(undefined, ACTOR);
    await outbox.encolar(operacion(ACTOR, 1));
    let iniciarTramo!: () => void;
    const tramoIniciado = new Promise<void>(resolve => { iniciarTramo = resolve; });
    const fetchFn = vi.fn(() => {
      iniciarTramo();
      return new Promise<Response>(() => {});
    });
    const api = {
      asegurarInspeccion: vi.fn().mockResolvedValue({ id: INSPECCION, estado: 'BORRADOR' }),
      solicitarUrlSubida: vi.fn(),
      subirAUrlPrefirmada: vi.fn(),
    };
    const deps = { outbox, api, fs: new MemoryFilesystemAdapter(), apiUrl: 'http://api.test', fetchFn };
    vi.useFakeTimers();
    try {
      const pasada = useSincronizacionStore.getState().sincronizarAhora({ token: 'token', deps });
      await tramoIniciado;
      expect(useSincronizacionStore.getState().sincronizando).toBe(true);
      await vi.advanceTimersByTimeAsync(45_000);
      await pasada;
      expect(useSincronizacionStore.getState().sincronizando).toBe(false);
      expect(outbox.obtenerPendientes()[0].ultimoError).toMatch(/Tiempo de espera agotado/);

      fetchFn.mockRejectedValueOnce(new Error('sin conexión'));
      await useSincronizacionStore.getState().reintentarFallidas({ token: 'token', deps });
      expect(fetchFn).toHaveBeenCalledTimes(2);
      expect(useSincronizacionStore.getState().sincronizando).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
