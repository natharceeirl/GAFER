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

// Los avisos de diagnóstico de envío (lote rechazado, servicio sin enviar) son esperados aquí: no ensucian la salida.
const advertencias = vi.hoisted(() => ({ spy: null as null | { mockRestore: () => void } }));
beforeEach(() => {
  advertencias.spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  advertencias.spy?.mockRestore();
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
});
