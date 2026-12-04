import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const red = vi.hoisted(() => ({
  oyente: null as null | ((e: { isConnected?: boolean; isInternetReachable?: boolean }) => void),
  inicial: { isConnected: false, isInternetReachable: false } as { isConnected?: boolean; isInternetReachable?: boolean },
  remove: vi.fn(),
}));

vi.mock('expo-network', () => ({
  addNetworkStateListener: (fn: typeof red.oyente) => {
    red.oyente = fn;
    return { remove: red.remove };
  },
  getNetworkStateAsync: async () => red.inicial,
}));

import { ANTIRREBOTE_RECONEXION_MS, hayConexion, sincronizarAlReconectar } from './sincronizar-al-reconectar';

const emitir = (isConnected: boolean, isInternetReachable = isConnected) => red.oyente?.({ isConnected, isInternetReachable });

describe('sincronizarAlReconectar', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    red.oyente = null;
    red.inicial = { isConnected: false, isInternetReachable: false };
    red.remove.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('hayConexion exige red y no descarta internet solo si es desconocido', () => {
    expect(hayConexion({ isConnected: true, isInternetReachable: true })).toBe(true);
    expect(hayConexion({ isConnected: true })).toBe(true);
    expect(hayConexion({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(hayConexion({ isConnected: false })).toBe(false);
    expect(hayConexion({})).toBe(false);
  });

  it('dispara una pasada tras el antirrebote al pasar de sin conexión a conectado', async () => {
    const pasada = vi.fn();
    sincronizarAlReconectar(pasada);
    await vi.advanceTimersByTimeAsync(0);
    emitir(true);
    expect(pasada).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(ANTIRREBOTE_RECONEXION_MS);
    expect(pasada).toHaveBeenCalledTimes(1);
  });

  it('no dispara si ya estaba conectado al empezar ni por eventos conectado -> conectado', async () => {
    red.inicial = { isConnected: true, isInternetReachable: true };
    const pasada = vi.fn();
    sincronizarAlReconectar(pasada);
    await vi.advanceTimersByTimeAsync(0);
    emitir(true);
    emitir(true, true);
    await vi.advanceTimersByTimeAsync(ANTIRREBOTE_RECONEXION_MS * 2);
    expect(pasada).not.toHaveBeenCalled();
  });

  it('colapsa oscilaciones en una sola pasada y la cancela si vuelve a caerse', async () => {
    const pasada = vi.fn();
    sincronizarAlReconectar(pasada);
    await vi.advanceTimersByTimeAsync(0);
    emitir(true);
    await vi.advanceTimersByTimeAsync(500);
    emitir(false);
    await vi.advanceTimersByTimeAsync(ANTIRREBOTE_RECONEXION_MS * 2);
    expect(pasada).not.toHaveBeenCalled();

    emitir(true);
    await vi.advanceTimersByTimeAsync(300);
    emitir(false);
    emitir(true);
    await vi.advanceTimersByTimeAsync(ANTIRREBOTE_RECONEXION_MS);
    expect(pasada).toHaveBeenCalledTimes(1);
  });

  it('conectado a una red sin salida a internet no cuenta como reconexión', async () => {
    const pasada = vi.fn();
    sincronizarAlReconectar(pasada);
    await vi.advanceTimersByTimeAsync(0);
    emitir(true, false);
    await vi.advanceTimersByTimeAsync(ANTIRREBOTE_RECONEXION_MS * 2);
    expect(pasada).not.toHaveBeenCalled();
    emitir(true, true);
    await vi.advanceTimersByTimeAsync(ANTIRREBOTE_RECONEXION_MS);
    expect(pasada).toHaveBeenCalledTimes(1);
  });

  it('al cancelar quita la suscripción y descarta la pasada pendiente', async () => {
    const pasada = vi.fn();
    const cancelar = sincronizarAlReconectar(pasada);
    await vi.advanceTimersByTimeAsync(0);
    emitir(true);
    cancelar();
    await vi.advanceTimersByTimeAsync(ANTIRREBOTE_RECONEXION_MS * 2);
    expect(red.remove).toHaveBeenCalledTimes(1);
    expect(pasada).not.toHaveBeenCalled();
  });
});
