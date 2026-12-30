import { describe, expect, it } from 'vitest';
import { formatearFechaServicio, formatearInstanteLima } from './formato-servicio';

describe('formatearInstanteLima', () => {
  it('muestra la hora de Lima sin depender de la zona del teléfono', () => {
    expect(formatearInstanteLima('2026-12-29T14:46:24.219Z')).toBe('29/12/2026 09:46');
    expect(formatearInstanteLima('2026-12-29T09:46:24-05:00')).toBe('29/12/2026 09:46');
  });

  it('cambia de día y de año cuando corresponde', () => {
    expect(formatearInstanteLima('2027-01-01T03:10:00.000Z')).toBe('31/12/2026 22:10');
  });

  it('deja igual un texto que no es un instante con zona', () => {
    expect(formatearInstanteLima('29/12/2026 09:46')).toBe('29/12/2026 09:46');
    expect(formatearInstanteLima('2026-12-29T09:46')).toBe('2026-12-29T09:46');
  });
});

describe('formatearFechaServicio', () => {
  it('usa DD/MM/AAAA', () => {
    expect(formatearFechaServicio('2026-12-29')).toBe('29/12/2026');
    expect(formatearFechaServicio(undefined)).toBe('No especificada');
  });
});
