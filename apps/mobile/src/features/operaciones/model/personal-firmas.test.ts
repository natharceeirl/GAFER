import { describe, it, expect } from 'vitest';
import { crearFormularioCampo } from './formulario-campo';
import {
  cargoDesdeRolSesion,
  conIntegrantes,
  esCargoSupervisor,
  esDniValido,
  hayIntegranteSupervisor,
  integrantesDe,
  limpiarDni,
  prellenarTecnico,
  supervisorDe,
  tecnicoResponsableDe,
} from './personal-firmas';

function formulario() {
  return crearFormularioCampo({
    cliente: { razonSocial: 'ALICORP S.A.A.' },
    sede: { nombre: 'PLANTA_CALLAO' },
    servicio: { id: 'srv-1', tipo: 'DESRATIZACION' },
    tecnicoNombre: 'Marco Ponce',
  });
}

describe('personal-firmas', () => {
  it('valida el DNI de 8 dígitos y limpia lo que se escribe', () => {
    expect(esDniValido('12345678')).toBe(true);
    expect(esDniValido(' 12345678 ')).toBe(true);
    expect(esDniValido('1234567')).toBe(false);
    expect(esDniValido('1234567a')).toBe(false);
    expect(esDniValido(undefined)).toBe(false);
    expect(limpiarDni('12-34 56a78 99')).toBe('12345678');
  });

  it('mapea el rol de la sesión al cargo del acta', () => {
    expect(cargoDesdeRolSesion('TECNICO_OPERADOR')).toBe('Técnico');
    expect(cargoDesdeRolSesion('SUPERVISOR')).toBe('Supervisor de campo');
    expect(esCargoSupervisor('Supervisor de campo')).toBe(true);
    expect(esCargoSupervisor('Técnico')).toBe(false);
  });

  it('conIntegrantes mantiene `personal` (nombres) en sintonía y un formulario viejo se lee desde los nombres', () => {
    const f = formulario();
    const g = conIntegrantes(f, [
      { nombre: 'Marco Ponce', cargo: 'Técnico', dni: '45678912' },
      { nombre: 'Diana Rivas', cargo: 'Supervisor de campo', dni: '40123456' },
    ]);
    expect(g.personal).toEqual(['Marco Ponce', 'Diana Rivas']);
    expect(hayIntegranteSupervisor(g)).toBe(true);
    expect(supervisorDe(g)?.nombre).toBe('Diana Rivas');
    expect(tecnicoResponsableDe(g)?.nombre).toBe('Marco Ponce');

    expect(integrantesDe({ personal: ['Ana'], personalDetalle: undefined })).toEqual([{ nombre: 'Ana', cargo: '', dni: '' }]);
    expect(supervisorDe({ personal: ['Ana'] })).toBeNull();
  });

  it('prellenarTecnico completa lo vacío o lo que venía de la sesión y nunca pisa lo escrito', () => {
    const f = formulario();
    const sesion = { cargo: 'Técnico', dni: '11111111' };
    const conSesion = prellenarTecnico(f, 'Marco Ponce', sesion);
    expect(integrantesDe(conSesion)[0]).toEqual({ nombre: 'Marco Ponce', cargo: 'Técnico', dni: '11111111' });

    // Lo recordado en el teléfono reemplaza lo que venía de la sesión.
    const recordado = prellenarTecnico(conSesion, 'Marco Ponce', { cargo: 'Supervisor de campo', dni: '22222222' }, sesion);
    expect(integrantesDe(recordado)[0]).toMatchObject({ cargo: 'Supervisor de campo', dni: '22222222' });

    // Lo que el técnico escribió no se pisa.
    const editado = conIntegrantes(conSesion, [{ nombre: 'Marco Ponce', cargo: 'Ayudante', dni: '33333333' }]);
    expect(prellenarTecnico(editado, 'Marco Ponce', { cargo: 'Supervisor de campo', dni: '22222222' }, sesion)).toBe(editado);
    // Otro integrante no se toca, y sin cambios devuelve el mismo objeto.
    expect(prellenarTecnico(editado, 'Otra Persona', sesion)).toBe(editado);
    // Un DNI inválido de la sesión no se usa.
    expect(integrantesDe(prellenarTecnico(f, 'Marco Ponce', { dni: '123' }))[0].dni).toBe('');
  });
});
