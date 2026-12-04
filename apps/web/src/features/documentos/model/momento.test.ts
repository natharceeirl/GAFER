import { describe, expect, it } from 'vitest';
import { momentoLima } from './momento';

describe('momentoLima: fecha y hora de Lima para el historial', () => {
  const hoy = '2026-11-25';

  it('usa la fecha corta y la hora de Lima (UTC−5)', () => {
    expect(momentoLima('2026-11-24T18:30:00.000Z', hoy)).toBe('Ayer, 13:30');
    expect(momentoLima('2026-11-25T14:05:00.000Z', hoy)).toBe('Hoy, 09:05');
    expect(momentoLima('2026-10-02T03:00:00.000Z', hoy)).toBe('1 oct 2026, 22:00');
  });

  it('un texto que no es fecha se devuelve tal cual', () => {
    expect(momentoLima('sin fecha', hoy)).toBe('sin fecha');
  });
});
