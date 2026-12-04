import { describe, expect, it } from 'vitest';
import { fechaCorta, fechaHoraLima } from './fecha';

describe('fechaCorta: fechas de lista en español y cortas', () => {
  const hoy = '2026-12-03';

  it('dice "Hoy" y "Ayer" cuando corresponde', () => {
    expect(fechaCorta('2026-12-03', hoy)).toBe('Hoy');
    expect(fechaCorta('2026-12-02', hoy)).toBe('Ayer');
  });

  it('el resto lleva día sin cero, mes abreviado en minúsculas y año', () => {
    expect(fechaCorta('2026-12-01', hoy)).toBe('1 dic 2026');
    expect(fechaCorta('2026-09-15', hoy)).toBe('15 sep 2026');
    expect(fechaCorta('2027-01-04', hoy)).toBe('4 ene 2027');
  });

  it('"Ayer" cruza cambios de mes y de año', () => {
    expect(fechaCorta('2026-11-30', '2026-12-01')).toBe('Ayer');
    expect(fechaCorta('2026-12-31', '2027-01-01')).toBe('Ayer');
  });

  it('un instante ISO se lee en la fecha de Lima', () => {
    // 02:00 UTC del 4 de diciembre todavía es 3 de diciembre en Lima (UTC-5).
    expect(fechaCorta('2026-12-04T02:00:00.000Z', hoy)).toBe('Hoy');
    expect(fechaCorta('2026-11-24T15:00:00.000Z', hoy)).toBe('24 nov 2026');
  });

  it('devuelve el texto tal cual si no es una fecha', () => {
    expect(fechaCorta('', hoy)).toBe('');
    expect(fechaCorta('sin fecha', hoy)).toBe('sin fecha');
  });
});

describe('fechaHoraLima: reloj de Lima en formato comparable', () => {
  it('convierte un instante a fecha y hora de Lima (UTC-5)', () => {
    expect(fechaHoraLima(new Date('2026-12-03T14:05:00Z'))).toBe('2026-12-03T09:05');
    expect(fechaHoraLima(new Date('2026-12-04T03:30:00Z'))).toBe('2026-12-03T22:30');
  });
});
