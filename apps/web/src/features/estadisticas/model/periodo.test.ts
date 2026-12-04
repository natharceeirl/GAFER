import { describe, expect, it } from 'vitest';
import { periodoDelMes, periodoValido } from './periodo';

describe('período del panel (GAF-71)', () => {
  it('por defecto va del primer día del mes hasta hoy', () => {
    expect(periodoDelMes('2026-11-20')).toEqual({ desde: '2026-11-01', hasta: '2026-11-20' });
  });

  it('solo es válido con ambas fechas y en orden', () => {
    expect(periodoValido({ desde: '2026-11-01', hasta: '2026-11-01' })).toBe(true);
    expect(periodoValido({ desde: '', hasta: '2026-11-01' })).toBe(false);
    expect(periodoValido({ desde: '2026-11-02', hasta: '2026-11-01' })).toBe(false);
  });
});
