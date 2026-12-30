import { describe, expect, it } from 'vitest';
import { avisoPendientesCierreSesion } from './pendientes-cierre-sesion';

const NADA = { borradores: 0, cierres: 0, operaciones: 0, archivos: 0, planos: 0 };

describe('avisoPendientesCierreSesion', () => {
  it('no avisa si no queda nada en el teléfono', () => {
    expect(avisoPendientesCierreSesion(NADA)).toBe('');
  });

  it('dice cuántos servicios finalizados faltan enviar y qué pasa al salir', () => {
    const uno = avisoPendientesCierreSesion({ ...NADA, cierres: 1, operaciones: 4, archivos: 3 });
    expect(uno).toContain('Tiene 1 servicio finalizado que aún no se envió a la oficina.');
    expect(uno).toContain('no se enviarán hasta que usted vuelva a ingresar aquí con su usuario');
    expect(uno).toContain('«Todo enviado»');
    expect(avisoPendientesCierreSesion({ ...NADA, cierres: 3 })).toContain('Tiene 3 servicios finalizados que aún no se enviaron a la oficina.');
  });

  it('avisa también de datos sueltos por enviar', () => {
    expect(avisoPendientesCierreSesion({ ...NADA, operaciones: 1, archivos: 1 })).toContain('Tiene 2 datos que aún no se enviaron a la oficina.');
  });

  it('un servicio en curso no se confunde con uno finalizado', () => {
    const aviso = avisoPendientesCierreSesion({ ...NADA, borradores: 1 });
    expect(aviso).toBe('Tiene 1 servicio sin finalizar: queda guardado en este teléfono.');
    expect(avisoPendientesCierreSesion({ ...NADA, cierres: 1, borradores: 2 })).toContain('Además, tiene 2 servicios sin finalizar: quedan guardados');
  });
});
