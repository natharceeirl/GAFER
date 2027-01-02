import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ useWindowDimensions: vi.fn() }));

import { esPantallaBaja } from './pantalla-baja';

describe('esPantallaBaja (H-032)', () => {
  it('solo un celular girado: ni vertical ni tableta', () => {
    expect(esPantallaBaja(923, 411)).toBe(true);
    expect(esPantallaBaja(640, 360)).toBe(true);
    expect(esPantallaBaja(411, 923)).toBe(false);
    expect(esPantallaBaja(320, 470)).toBe(false);
    expect(esPantallaBaja(1024, 600)).toBe(false);
    expect(esPantallaBaja(1280, 800)).toBe(false);
  });
});
