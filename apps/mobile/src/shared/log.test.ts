import { afterEach, describe, expect, it, vi } from 'vitest';
import { log, limpiarEventosLog, obtenerEventosLog, MAX_EVENTOS_LOG } from './log';

afterEach(() => {
  limpiarEventosLog();
  vi.restoreAllMocks();
  delete (globalThis as { __DEV__?: boolean }).__DEV__;
});

describe('log', () => {
  it('no escribe en consola fuera de desarrollo pero sí guarda el evento', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    log.warn('aviso', 1);
    log.error('fallo', new Error('x'));
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    const eventos = obtenerEventosLog();
    expect(eventos.map((e) => [e.nivel, e.mensaje])).toEqual([['warn', 'aviso'], ['error', 'fallo']]);
    expect(eventos[0].detalle).toEqual([1]);
  });

  it('escribe en consola en desarrollo', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    (globalThis as { __DEV__?: boolean }).__DEV__ = true;
    log.warn('aviso', 'a');
    log.error('fallo');
    expect(warn).toHaveBeenCalledWith('aviso', 'a');
    expect(error).toHaveBeenCalledWith('fallo');
  });

  it('conserva solo los últimos eventos', () => {
    for (let i = 0; i < MAX_EVENTOS_LOG + 10; i++) log.warn(`e${i}`);
    const eventos = obtenerEventosLog();
    expect(eventos).toHaveLength(MAX_EVENTOS_LOG);
    expect(eventos[0].mensaje).toBe('e10');
    expect(eventos[eventos.length - 1].mensaje).toBe(`e${MAX_EVENTOS_LOG + 9}`);
  });
});
