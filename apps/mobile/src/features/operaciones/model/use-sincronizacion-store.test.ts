import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos } from '../../../shared/db/sqlite';
import { OutboxQueue } from '../../../shared/db/outbox';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { useSincronizacionStore } from './use-sincronizacion-store';
import { useBorradorStore } from './use-borrador-store';

const SERVICIO = '11111111-2222-4333-8444-555555555555';
const INSPECCION = '99999999-8888-4777-8666-555555555555';
const ACTOR = '33333333-3333-4000-8000-000000000001';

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
  afterEach(async () => cerrarBaseDeDatos());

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
    const outbox = new OutboxQueue();
    await outbox.inicializar();
    await outbox.encolar({
      operationId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
      tipo: 'REGISTRO_ESTACION',
      agregadoId: SERVICIO,
      actorId: ACTOR,
      clienteTimestamp: '2026-11-30T10:00:00.000Z',
      payload: { numeroEstacion: 1, huboConsumo: false },
    });
    await outbox.apartarPendientes(SERVICIO, 'sin permiso', 'SIN_PERMISO');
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
      deps: { api, outbox, fs, archivos: new ArchivosLocalRepository(undefined, fs), apiUrl: 'http://api.test', fetchFn: fetchFn as unknown as typeof fetch },
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(useSincronizacionStore.getState().resultados[SERVICIO]?.estado).toBe('SINCRONIZADO');
    expect(useSincronizacionStore.getState().operacionesFallidas).toBe(0);
  });
});
