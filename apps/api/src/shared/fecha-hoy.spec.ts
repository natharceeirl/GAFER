import { fechaHoyLima } from './fecha-hoy';

describe('fechaHoyLima', () => {
  it('usa la fecha de Lima (UTC-5), no la de UTC', () => {
    expect(fechaHoyLima(new Date('2026-11-25T02:30:00Z'))).toBe('2026-11-24');
    expect(fechaHoyLima(new Date('2026-11-25T05:00:00Z'))).toBe('2026-11-25');
  });

  it('devuelve AAAA-MM-DD', () => {
    expect(fechaHoyLima()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it.each([
    ['18:59 Lima', '2026-12-28T23:59:59Z', '2026-12-28'],
    ['19:00 Lima (ya es día siguiente en UTC)', '2026-12-29T00:00:00Z', '2026-12-28'],
    ['22:00 Lima', '2026-12-29T03:00:00Z', '2026-12-28'],
    ['23:59 Lima', '2026-12-29T04:59:59Z', '2026-12-28'],
    ['00:00 Lima', '2026-12-29T05:00:00Z', '2026-12-29'],
    ['cierre de mes (30 nov 23:59 Lima)', '2026-12-01T04:59:59Z', '2026-11-30'],
    ['cierre de año (31 dic 23:59 Lima)', '2027-01-01T04:59:59Z', '2026-12-31'],
    ['inicio de año (1 ene 00:00 Lima)', '2027-01-01T05:00:00Z', '2027-01-01'],
  ])('respeta el límite horario de %s', (_etiqueta, isoUtc, esperada) => {
    expect(fechaHoyLima(new Date(isoUtc))).toBe(esperada);
  });
});
