import { describe, it, expect } from 'vitest';
import { ajustarFecha, ajustarHora, dateAFecha, dateAHora, fechaADate, horaADate, esFechaValida, esHoraValida, fechaHoy, fechaLegible, horaAhora } from './tiempo';

describe('selectores de hora y fecha (GAF-118)', () => {
  it('ajusta la hora por minutos y da la vuelta a las 24 h', () => {
    expect(ajustarHora('08:30', 5)).toBe('08:35');
    expect(ajustarHora('08:30', -60)).toBe('07:30');
    expect(ajustarHora('23:55', 10)).toBe('00:05');
    expect(ajustarHora('00:05', -10)).toBe('23:55');
  });

  it('una hora vacía o inválida parte de las 00:00', () => {
    expect(ajustarHora(undefined, 60)).toBe('01:00');
    expect(ajustarHora('25:99', 5)).toBe('00:05');
  });

  it('valida el formato de hora y de fecha, incluidas fechas imposibles', () => {
    expect(esHoraValida('08:30')).toBe(true);
    expect(esHoraValida('8:30')).toBe(false);
    expect(esFechaValida('2026-11-30')).toBe(true);
    expect(esFechaValida('2026-02-30')).toBe(false);
    expect(esFechaValida('30/11/2026')).toBe(false);
  });

  it('ajusta la fecha por días, cruzando mes y año', () => {
    expect(ajustarFecha('2026-11-30', 1)).toBe('2026-12-01');
    expect(ajustarFecha('2026-01-01', -1)).toBe('2025-12-31');
    expect(ajustarFecha('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('una fecha vacía parte de hoy en hora local', () => {
    const tarde = new Date(2026, 10, 30, 21, 30); // 21:30 hora local
    expect(fechaHoy(tarde)).toBe('2026-11-30');
    expect(ajustarFecha(undefined, 1, tarde)).toBe('2026-12-01');
    expect(horaAhora(tarde)).toBe('21:30');
  });

  it('muestra la fecha en palabras', () => {
    expect(fechaLegible('2026-11-30')).toBe('lun 30 nov 2026');
    expect(fechaLegible('')).toBe('');
  });

  it('convierte entre texto y las fechas del reloj y calendario del sistema, en hora local', () => {
    const base = new Date(2026, 10, 30, 9, 0);
    expect(dateAHora(horaADate('08:30', base))).toBe('08:30');
    expect(dateAHora(horaADate(undefined, base))).toBe('09:00');
    expect(dateAFecha(fechaADate('2026-12-25', base))).toBe('2026-12-25');
    expect(dateAFecha(fechaADate('', new Date(2026, 10, 30, 23, 30)))).toBe('2026-11-30');
  });
});
