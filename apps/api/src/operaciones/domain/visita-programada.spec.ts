import {
  exigirFechaProgramable,
  exigirServicioProgramable,
  exigirTitularValido,
  exigirVisitaEditable,
  ServicioProgramable,
  VisitaReglaError,
} from './visita-programada';

function fallo(fn: () => void): VisitaReglaError {
  try {
    fn();
  } catch (error) {
    if (error instanceof VisitaReglaError) return error;
    throw error;
  }
  throw new Error('Se esperaba un VisitaReglaError');
}

describe('Reglas de programación de visitas (GAF-72)', () => {
  const servicio: ServicioProgramable = {
    servicioId: 's1',
    proyectoId: 'p1',
    clienteId: 'c1',
    estado: 'ACTIVO',
    estadoTrabajo: 'PROGRAMADO',
    proyectoActivo: true,
    clienteActivo: true,
  };

  describe('exigirServicioProgramable', () => {
    it('admite servicios activos PROGRAMADO o EJECUTADO (un servicio recurrente sigue recibiendo visitas)', () => {
      expect(() => exigirServicioProgramable(servicio)).not.toThrow();
      expect(() => exigirServicioProgramable({ ...servicio, estadoTrabajo: 'EJECUTADO' })).not.toThrow();
    });

    it.each(['CONCLUIDO', 'CANCELADO'] as const)('rechaza un servicio %s como conflicto', (estadoTrabajo) => {
      const error = fallo(() => exigirServicioProgramable({ ...servicio, estadoTrabajo }));
      expect(error.tipo).toBe('CONFLICTO');
      expect(error.message).toContain(`está ${estadoTrabajo.toLowerCase()}`);
    });

    it('rechaza un servicio, una sede o un cliente dados de baja', () => {
      expect(fallo(() => exigirServicioProgramable({ ...servicio, estado: 'INACTIVO' })).message).toMatch(/servicio está dado de baja/);
      expect(fallo(() => exigirServicioProgramable({ ...servicio, proyectoActivo: false })).message).toMatch(/sede está dada de baja/);
      expect(fallo(() => exigirServicioProgramable({ ...servicio, clienteActivo: false })).message).toMatch(/cliente está dado de baja/);
    });
  });

  describe('exigirTitularValido', () => {
    it('admite un técnico operador activo', () => {
      expect(() => exigirTitularValido({ id: 't1', cargo: 'TECNICO_OPERADOR', estado: 'ACTIVO' })).not.toThrow();
    });

    it('rechaza como dato inválido del campo tecnicoTitularId: inexistente, otro cargo o inactivo', () => {
      for (const candidato of [
        null,
        { id: 't1', cargo: 'SUPERVISOR' as const, estado: 'ACTIVO' as const },
        { id: 't1', cargo: 'TECNICO_OPERADOR' as const, estado: 'INACTIVO' as const },
      ]) {
        const error = fallo(() => exigirTitularValido(candidato));
        expect(error.tipo).toBe('INVALIDA');
        expect(error.campo).toBe('tecnicoTitularId');
      }
    });
  });

  describe('exigirFechaProgramable', () => {
    it('admite hoy y fechas futuras (hoy en Lima)', () => {
      expect(() => exigirFechaProgramable('2026-11-30', '2026-11-30')).not.toThrow();
      expect(() => exigirFechaProgramable('2026-12-01', '2026-11-30')).not.toThrow();
    });

    it('rechaza una fecha pasada como dato inválido del campo fecha', () => {
      const error = fallo(() => exigirFechaProgramable('2026-11-29', '2026-11-30'));
      expect(error).toMatchObject({ tipo: 'INVALIDA', campo: 'fecha' });
    });
  });

  describe('exigirVisitaEditable', () => {
    it('admite una visita sin inspección ni registro de campo', () => {
      expect(() => exigirVisitaEditable({ editable: true })).not.toThrow();
    });

    it('rechaza como conflicto una visita con la inspección ya iniciada', () => {
      const error = fallo(() => exigirVisitaEditable({ editable: false }));
      expect(error.tipo).toBe('CONFLICTO');
      expect(error.message).toMatch(/inspección/);
    });
  });
});
