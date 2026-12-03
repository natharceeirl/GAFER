import { Cliente } from '../domain/cliente';
import { instantaneaAuditable } from './instantanea-auditoria';

describe('instantaneaAuditable (GAF-75)', () => {
  it('copia la entidad como datos planos, incluidos sus campos privados como el estado', () => {
    const cliente = new Cliente({
      id: 'c-1',
      razonSocial: 'Kallpa',
      ruc: '20508565434',
      codigoCorto: 'KALLPA',
      direccionFiscal: 'Mollendo',
      giroNegocio: 'Energia',
      contactoNombre: 'Carlos',
      contactoCargo: 'Jefe',
      contactoTelefono: '958123456',
      contactoCorreo: 'carlos@kallpa.pe',
    });

    const copia = instantaneaAuditable(cliente);
    cliente.desactivar();

    expect(copia).toEqual(expect.objectContaining({ id: 'c-1', razonSocial: 'Kallpa', estado: 'ACTIVO' }));
  });

  it('nunca guarda claves, hashes ni tokens, aunque estén anidados', () => {
    const copia = instantaneaAuditable({ usuario: 'JPEREZ', claveHash: 'x', datos: { password: 'y', tokenVersion: 3, nombre: 'Juan' } });

    expect(copia).toEqual({ usuario: 'JPEREZ', datos: { nombre: 'Juan' } });
  });

  it('sin entidad devuelve null', () => {
    expect(instantaneaAuditable(null)).toBeNull();
    expect(instantaneaAuditable(undefined)).toBeNull();
  });
});
