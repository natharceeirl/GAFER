import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diaMes, fechaCorta, fechaHoraCorta, fechaHoraLima, fechasLegibles } from './fecha';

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

describe('fechaCorta sin «hoy»: fecha absoluta', () => {
  it('nunca dice "Hoy" ni "Ayer"', () => {
    expect(fechaCorta(fechaHoraLima(new Date()).slice(0, 10))).toMatch(/^\d{1,2} [a-z]{3} \d{4}$/);
    expect(fechaCorta('2027-01-24')).toBe('24 ene 2027');
  });

  it('diaMes deja solo el día y el mes', () => {
    expect(diaMes('2026-11-05')).toBe('5 nov');
    expect(diaMes('otro')).toBe('otro');
  });
});

describe('fechaHoraCorta: fecha y hora de Lima', () => {
  const hoy = '2026-11-25';

  it('usa la fecha corta y la hora de Lima (UTC−5)', () => {
    expect(fechaHoraCorta('2026-12-29T00:31:00.000Z')).toBe('28 dic 2026, 19:31');
    expect(fechaHoraCorta('2026-11-24T18:30:00.000Z', hoy)).toBe('Ayer, 13:30');
    expect(fechaHoraCorta('2026-11-25T14:05:00.000Z', hoy)).toBe('Hoy, 09:05');
    expect(fechaHoraCorta('2026-10-02T03:00:00.000Z', hoy)).toBe('1 oct 2026, 22:00');
  });

  it('un texto que no es fecha se devuelve tal cual', () => {
    expect(fechaHoraCorta('sin fecha', hoy)).toBe('sin fecha');
  });
});

describe('fechaHoraLima: reloj de Lima en formato comparable', () => {
  it('convierte un instante a fecha y hora de Lima (UTC-5)', () => {
    expect(fechaHoraLima(new Date('2026-12-03T14:05:00Z'))).toBe('2026-12-03T09:05');
    expect(fechaHoraLima(new Date('2026-12-04T03:30:00Z'))).toBe('2026-12-03T22:30');
  });
});

describe('fechasLegibles: textos del API con fechas dentro', () => {
  it('cambia las fechas sueltas y no toca códigos que las contienen', () => {
    expect(fechasLegibles('sin servicio hace 120 días (último el 2026-08-30)')).toBe('sin servicio hace 120 días (último el 30 ago 2026)');
    expect(fechasLegibles('Lote L-2026-08-30 y 2026-08-30-A')).toBe('Lote L-2026-08-30 y 2026-08-30-A');
    expect(fechasLegibles('sin fechas')).toBe('sin fechas');
  });
});

describe('formato único', () => {
  it('ninguna pantalla da formato a fechas por su cuenta: todas usan este módulo', () => {
    const raiz = join(__dirname, '../..');
    const propios = readdirSync(raiz, { recursive: true, encoding: 'utf8' })
      .filter((ruta) => /\.tsx?$/.test(ruta) && !/\.test\.tsx?$/.test(ruta) && /toLocale(Date|Time)String/.test(readFileSync(join(raiz, ruta), 'utf8')));
    expect(propios).toEqual([]);
  });
});
