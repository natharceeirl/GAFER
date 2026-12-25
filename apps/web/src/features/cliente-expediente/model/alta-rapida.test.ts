import { describe, expect, it } from 'vitest';
import type { ClienteFila } from './cliente-fila';
import { validarProyecto } from './validaciones';
import { erroresDelPlano, NOMBRE_PLANO_INICIAL, NOMBRE_SEDE_PRINCIPAL, pideElPlano, sedePrincipalDe, sedePrincipalRegistrada } from './alta-rapida';

const cliente: ClienteFila = {
  id: '3f0c6d5e-0d1a-4f43-9d0e-2f3a8f6f9a11',
  codigoCorto: 'MUESTRA',
  razonSocial: 'Muestra Alimentos S.A.C.',
  ruc: '20611122233',
  giro: 'Alimentos',
  direccionFiscal: '  Av. Ejército 101 ',
  contacto: { nombre: 'Carla Pinto', cargo: 'Jefa de Calidad', telefono: '959 123 456', correo: 'cpinto@muestra.pe' },
  ultimoServicio: null,
  proximoVencimiento: null,
  anticipacionAlertaDias: 30,
  estado: 'ACTIVO',
};

const ubicacion = { distrito: 'Cayma', provincia: 'Arequipa', departamento: 'Arequipa' };

const archivo = (tipo: string, bytes = 10) => new File([new Uint8Array(bytes)], 'plano', { type: tipo });

describe('alta rápida: sede PRINCIPAL para empresas sin sedes', () => {
  it('toma la dirección fiscal y el contacto principal del cliente, con la ubicación indicada', () => {
    const sede = sedePrincipalDe(cliente, ubicacion);

    expect(sede).toMatchObject({
      nombre: 'PRINCIPAL',
      direccion: 'Av. Ejército 101',
      distrito: 'Cayma',
      provincia: 'Arequipa',
      departamento: 'Arequipa',
      contactoNombre: 'Carla Pinto',
      contactoCargo: 'Jefa de Calidad',
      contactoTelefono: '959 123 456',
      observaciones: '',
    });
  });

  it('el nombre PRINCIPAL cumple la regla de nombres de sede y la sede resultante es válida', () => {
    expect(NOMBRE_SEDE_PRINCIPAL).toMatch(/^[A-Z0-9_]{4,20}$/);
    expect(validarProyecto(sedePrincipalDe(cliente, ubicacion), [])).toEqual({});
  });

  it('sin distrito la sede no es válida', () => {
    expect(validarProyecto(sedePrincipalDe(cliente, { ...ubicacion, distrito: ' ' }), [])).toHaveProperty('distrito');
  });

  it('encuentra la sede PRINCIPAL ya registrada para reutilizarla', () => {
    expect(sedePrincipalRegistrada([{ id: '1', nombre: 'PLANTA' }, { id: '2', nombre: 'PRINCIPAL' }])).toEqual({ id: '2', nombre: 'PRINCIPAL' });
    expect(sedePrincipalRegistrada([{ id: '1', nombre: 'PLANTA' }])).toBeUndefined();
  });
});

describe('alta rápida: plano del local', () => {
  it('solo se pide para desratización', () => {
    expect(pideElPlano('DRT')).toBe(true);
    expect(pideElPlano('DSF')).toBe(false);
    expect(pideElPlano('DSS')).toBe(false);
  });

  it('propone un nombre de plano por defecto', () => {
    expect(NOMBRE_PLANO_INICIAL).toBe('Planta principal');
  });

  it('exige nombre e imagen PNG o JPEG', () => {
    expect(erroresDelPlano('Planta principal', archivo('image/png'))).toEqual({});
    expect(erroresDelPlano('Planta principal', archivo('image/jpeg'))).toEqual({});
    expect(erroresDelPlano('   ', archivo('image/png'))).toEqual({ nombre: 'Escriba el nombre del plano.' });
    expect(erroresDelPlano('x'.repeat(101), archivo('image/png')).nombre).toMatch(/100 caracteres/);
    expect(erroresDelPlano('Planta principal', null)).toEqual({ archivo: 'Elija la imagen del plano.' });
    expect(erroresDelPlano('Planta principal', archivo('application/pdf')).archivo).toMatch(/PNG o JPEG/);
    expect(erroresDelPlano('Planta principal', archivo('image/png', 0)).archivo).toMatch(/vacío/);
  });
});
