import { describe, expect, it } from 'vitest';
import {
  explicacionFrecuencia, fechasPorFrecuencia, hastaPredeterminado, limiteProgramacion, MAXIMO_FECHAS, primerDiaDelMes, semanasDelMes, ultimoDiaDelMes,
} from './calendario';

describe('fechasPorFrecuencia', () => {
  it('incluye el inicio y el día bisiesto en una frecuencia diaria', () => {
    expect(fechasPorFrecuencia('2028-02-26', 'DIARIA', '2028-02-29').fechas).toEqual(['2028-02-26', '2028-02-27', '2028-02-28', '2028-02-29']);
    expect(fechasPorFrecuencia('2027-02-26', 'DIARIA', '2027-02-28').fechas).toEqual(['2027-02-26', '2027-02-27', '2027-02-28']);
  });

  it.each([
    ['SEMANAL', ['2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08']],
    ['DECADAL', ['2026-12-18', '2026-12-28', '2027-01-07']],
    ['QUINCENAL', ['2026-12-18', '2027-01-02']],
  ] as const)('cuenta los intervalos de %s desde el inicio y cruza el cambio de mes', (frecuencia, fechas) => {
    expect(fechasPorFrecuencia('2026-12-18', frecuencia, '2027-01-10').fechas).toEqual(fechas);
  });

  it.each([
    ['MENSUAL', ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31', '2027-08-31', '2027-09-30', '2027-10-31', '2027-11-30', '2027-12-31', '2028-01-31']],
    ['BIMESTRAL', ['2027-01-31', '2027-03-31', '2027-05-31', '2027-07-31', '2027-09-30', '2027-11-30', '2028-01-31']],
    ['TRIMESTRAL', ['2027-01-31', '2027-04-30', '2027-07-31', '2027-10-31', '2028-01-31']],
    ['SEMESTRAL', ['2027-01-31', '2027-07-31', '2028-01-31']],
    ['ANUAL', ['2027-01-31', '2028-01-31']],
  ] as const)('usa meses calendario para %s sin correr el día por un mes corto', (frecuencia, fechas) => {
    expect(fechasPorFrecuencia('2027-01-31', frecuencia, limiteProgramacion('2027-01-31')).fechas).toEqual(fechas);
  });

  it('una visita puntual no se repite y dice por qué', () => {
    expect(fechasPorFrecuencia('2026-12-31', 'PUNTUAL', '2027-12-31')).toEqual({ fechas: ['2026-12-31'], siguiente: null, recortada: false });
    expect(explicacionFrecuencia('PUNTUAL')).toMatch(/puntual.*una sola vez/);
  });

  it('indica la primera fecha que queda fuera y si se llegó al máximo por envío', () => {
    expect(fechasPorFrecuencia('2027-01-10', 'MENSUAL', '2027-01-31')).toEqual({ fechas: ['2027-01-10'], siguiente: '2027-02-10', recortada: false });
    const diaria = fechasPorFrecuencia('2027-01-01', 'DIARIA', '2027-12-31');
    expect(diaria.fechas).toHaveLength(MAXIMO_FECHAS);
    expect(diaria).toMatchObject({ siguiente: '2027-03-02', recortada: true });
    expect(fechasPorFrecuencia('2027-01-01', 'SEMANAL', '2028-01-01').recortada).toBe(false);
  });

  it.each(['', '2027-2-01', '2027-02-29', '2027-02-00', '2027-04-31', '2027-13-01'])(
    'devuelve una lista vacía si la fecha es inválida (%s)', (fecha) => {
      expect(fechasPorFrecuencia(fecha, 'DIARIA', '2027-12-31').fechas).toEqual([]);
      expect(fechasPorFrecuencia('2027-01-01', 'DIARIA', fecha).fechas).toEqual([]);
    },
  );
});

describe('hastaPredeterminado', () => {
  it('propone el fin del mes de inicio cuando en él cabe otra visita', () => {
    expect(hastaPredeterminado('2026-12-03', 'SEMANAL')).toBe('2026-12-31');
    expect(hastaPredeterminado('2026-12-16', 'QUINCENAL')).toBe('2026-12-31');
  });

  it('propone la segunda fecha cuando en el mes de inicio no cabe otra', () => {
    expect(hastaPredeterminado('2026-12-28', 'SEMANAL')).toBe('2027-01-04');
    expect(hastaPredeterminado('2027-01-31', 'MENSUAL')).toBe('2027-02-28');
    expect(hastaPredeterminado('2027-01-10', 'ANUAL')).toBe('2028-01-10');
    expect(hastaPredeterminado('2027-01-10', 'PUNTUAL')).toBe('2027-01-10');
  });
});

describe('mes del calendario', () => {
  it('navega entre meses desde cualquier día y cruza el cambio de año', () => {
    expect(primerDiaDelMes('2026-12-31', 1)).toBe('2027-01-01');
    expect(primerDiaDelMes('2027-01-01', -1)).toBe('2026-12-01');
    expect(ultimoDiaDelMes('2028-02-12')).toBe('2028-02-29');
  });

  it('alinea cada semana de lunes a domingo y deja en blanco los días fuera del mes', () => {
    const semanas = semanasDelMes('2026-03-01');
    expect(semanas).toHaveLength(6);
    expect(semanas[0]).toEqual([null, null, null, null, null, null, '2026-03-01']);
    expect(semanas[5]).toEqual(['2026-03-30', '2026-03-31', null, null, null, null, null]);
    expect(semanas.flat().filter(Boolean)).toHaveLength(31);
  });
});
