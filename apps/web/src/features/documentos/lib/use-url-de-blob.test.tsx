import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useUrlDeBlob } from './use-url-de-blob';

describe('useUrlDeBlob', () => {
  const crear = vi.fn();
  const revocar = vi.fn();
  let n = 0;

  beforeEach(() => {
    n = 0;
    crear.mockReset().mockImplementation(() => `blob:visor/${++n}`);
    revocar.mockReset();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: crear, revokeObjectURL: revocar }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sin blob no crea ninguna URL', () => {
    const { result } = renderHook(() => useUrlDeBlob(null));
    expect(result.current).toBeNull();
    expect(crear).not.toHaveBeenCalled();
  });

  it('crea una URL para el blob y la revoca al desmontar', () => {
    const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    const { result, unmount } = renderHook(() => useUrlDeBlob(blob));
    expect(result.current).toBe('blob:visor/1');
    expect(crear).toHaveBeenCalledWith(blob);

    unmount();
    expect(revocar).toHaveBeenCalledWith('blob:visor/1');
  });

  it('al cambiar el blob revoca la URL anterior y entrega una nueva', () => {
    const { result, rerender } = renderHook(({ blob }) => useUrlDeBlob(blob), {
      initialProps: { blob: new Blob(['v1']) as Blob | null },
    });
    expect(result.current).toBe('blob:visor/1');

    rerender({ blob: new Blob(['v2']) });
    expect(revocar).toHaveBeenCalledWith('blob:visor/1');
    expect(result.current).toBe('blob:visor/2');

    rerender({ blob: null });
    expect(revocar).toHaveBeenCalledWith('blob:visor/2');
    expect(result.current).toBeNull();
  });

  it('el mismo blob conserva su URL entre renders', () => {
    const blob = new Blob(['v1']);
    const { rerender } = renderHook(() => useUrlDeBlob(blob));
    rerender();
    rerender();
    expect(crear).toHaveBeenCalledTimes(1);
    expect(revocar).not.toHaveBeenCalled();
  });
});
