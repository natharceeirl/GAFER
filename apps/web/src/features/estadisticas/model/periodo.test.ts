import { describe, expect, it } from 'vitest';
import { ALCANCES_PERIODO, periodoDelAlcance, periodoDelMes, periodoValido } from './periodo';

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

describe('alcance del período: mes, trimestre, año o últimos meses (spec §10.1)', () => {
  it('el mes, el trimestre y el año en curso empiezan en su primer día y terminan hoy', () => {
    expect(periodoDelAlcance('2026-11-20', 'mes')).toEqual({ desde: '2026-11-01', hasta: '2026-11-20' });
    expect(periodoDelAlcance('2026-11-20', 'trimestre')).toEqual({ desde: '2026-10-01', hasta: '2026-11-20' });
    expect(periodoDelAlcance('2026-02-03', 'trimestre')).toEqual({ desde: '2026-01-01', hasta: '2026-02-03' });
    expect(periodoDelAlcance('2026-11-20', 'anio')).toEqual({ desde: '2026-01-01', hasta: '2026-11-20' });
  });

  it('los últimos N meses incluyen el mes en curso hasta hoy', () => {
    expect(periodoDelAlcance('2026-11-20', '6')).toEqual({ desde: '2026-06-01', hasta: '2026-11-20' });
    expect(periodoDelAlcance('2026-02-10', '3')).toEqual({ desde: '2025-12-01', hasta: '2026-02-10' });
  });

  it('ofrece las opciones con su texto', () => {
    expect(ALCANCES_PERIODO.map((a) => a.texto)).toEqual(['Mes actual', 'Trimestre actual', 'Año actual', 'Últimos 3 meses', 'Últimos 6 meses', 'Últimos 12 meses']);
  });
});
