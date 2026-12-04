import { describe, expect, it } from 'vitest';
import { estadoVisitaHoy } from './servicios-hoy';

/** 10:00 en Lima (UTC-5) del 3 de diciembre de 2026. */
const AHORA = new Date('2026-12-03T15:00:00Z');

describe('estadoVisitaHoy: una visita pendiente cuya hora ya pasó está atrasada', () => {
  it('pendiente con hora pasada en Lima → ATRASADO', () => {
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '08:30', estadoCampo: 'PENDIENTE' }, AHORA)).toBe('ATRASADO');
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '09:59', estadoCampo: 'PENDIENTE' }, AHORA)).toBe('ATRASADO');
  });

  it('pendiente justo a la hora o después sigue pendiente', () => {
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '10:00', estadoCampo: 'PENDIENTE' }, AHORA)).toBe('PENDIENTE');
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '16:00', estadoCampo: 'PENDIENTE' }, AHORA)).toBe('PENDIENTE');
  });

  it('un día anterior pendiente está atrasado; uno posterior no', () => {
    expect(estadoVisitaHoy({ fecha: '2026-12-02', hora: '23:00', estadoCampo: 'PENDIENTE' }, AHORA)).toBe('ATRASADO');
    expect(estadoVisitaHoy({ fecha: '2026-12-04', hora: '07:00', estadoCampo: 'PENDIENTE' }, AHORA)).toBe('PENDIENTE');
  });

  it('en curso o en revisión nunca se marcan como atrasados', () => {
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '08:00', estadoCampo: 'EN_CURSO' }, AHORA)).toBe('EN_CURSO');
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '08:00', estadoCampo: 'EN_REVISION' }, AHORA)).toBe('EN_REVISION');
  });

  it('usa la hora de Lima, no la UTC: 04:00 UTC es 23:00 del día anterior en Lima', () => {
    const casiMedianoche = new Date('2026-12-04T04:00:00Z');
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '23:30', estadoCampo: 'PENDIENTE' }, casiMedianoche)).toBe('PENDIENTE');
    expect(estadoVisitaHoy({ fecha: '2026-12-03', hora: '22:30', estadoCampo: 'PENDIENTE' }, casiMedianoche)).toBe('ATRASADO');
  });
});
