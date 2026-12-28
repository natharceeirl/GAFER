import { Cliente } from './cliente';

describe('Cliente', () => {
  it('crea un cliente ACTIVO por defecto con código corto válido', () => {
    const cliente = new Cliente('c1', 'KAPPA', 'Kappa S.A.C.');
    expect(cliente.getEstado()).toBe('ACTIVO');
  });

  it('rechaza un código corto en minúsculas', () => {
    expect(() => new Cliente('c1', 'kappa', 'Kappa S.A.C.')).toThrow();
  });

  it.each(['ABC', 'VET-INSTAL', 'VET-INSTAL_123456789'])('acepta el código corto %s', (codigoCorto) => {
    expect(new Cliente('c1', codigoCorto, 'Kappa S.A.C.').codigoCorto).toBe(codigoCorto);
  });

  it('rechaza un código corto de menos de 3 caracteres', () => {
    expect(() => new Cliente('c1', 'AB', 'Kappa S.A.C.')).toThrow();
  });

  it('permite desactivar sin borrar el historial (solo cambia estado)', () => {
    const cliente = new Cliente('c1', 'KAPPA', 'Kappa S.A.C.');
    cliente.desactivar();
    expect(cliente.getEstado()).toBe('INACTIVO');
  });
});
