import { describe, expect, it } from 'vitest';
import { fechasPorFrecuencia, primerDiaDelMes, semanasDelMes, ultimoDiaDelMes } from './calendario';

describe('fechasPorFrecuencia', () => {
  it('incluye el inicio y el día bisiesto en una frecuencia diaria', () => {
    expect(fechasPorFrecuencia('2028-02-26', 'DIARIA')).toEqual(['2028-02-26', '2028-02-27', '2028-02-28', '2028-02-29']);
    expect(fechasPorFrecuencia('2027-02-26', 'DIARIA')).toEqual(['2027-02-26', '2027-02-27', '2027-02-28']);
  });

  it.each([
    ['SEMANAL', ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']],
    ['DECADAL', ['2026-12-03', '2026-12-13', '2026-12-23']],
    ['QUINCENAL', ['2026-12-03', '2026-12-18']],
  ] as const)('cuenta los intervalos de %s desde el inicio y se detiene al cambiar de mes', (frecuencia, fechas) => {
    expect(fechasPorFrecuencia('2026-12-03', frecuencia)).toEqual(fechas);
  });

  it.each(['MENSUAL', 'BIMESTRAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL', 'PUNTUAL'] as const)(
    'incluye una fecha para %s en el mes de inicio', (frecuencia) => {
      expect(fechasPorFrecuencia('2026-12-31', frecuencia)).toEqual(['2026-12-31']);
    },
  );

  it.each(['', '2027-2-01', '2027-02-29', '2027-02-00', '2027-04-31', '2027-13-01'])(
    'devuelve una lista vacía si la fecha es inválida (%s)', (fecha) => {
      expect(fechasPorFrecuencia(fecha, 'DIARIA')).toEqual([]);
    },
  );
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
