import { describe, expect, it } from 'vitest';
import { MONTO_MAXIMO } from './comun';
import {
  ProyectoActualizacionSchema,
  ProyectoDetalleSchema,
  ProyectoRegistroSchema,
  ProyectoSchema,
} from './proyecto';
import { esperarFallaEn } from './pruebas';
import { CLIENTE_VARIOS, esClienteVarios } from './cliente';

const registro = {
  clienteId: '11111111-1111-1111-1111-111111111111',
  nombre: 'PLANTA_SUR',
  direccionSede: 'Carretera Costanera Km 12',
  distrito: 'Mollendo',
  provincia: 'Islay',
  departamento: 'Arequipa',
  contactoNombre: 'Mario Vargas',
  contactoCargo: 'Jefe de planta',
  contactoTelefono: '958123456',
};

describe('ProyectoRegistroSchema (Spec §7.2)', () => {
  it('acepta una sede válida con y sin observaciones', () => {
    expect(ProyectoRegistroSchema.safeParse(registro).success).toBe(true);
    expect(ProyectoRegistroSchema.safeParse({ ...registro, observaciones: 'Acceso por puerta 2' }).success).toBe(true);
    expect(ProyectoRegistroSchema.safeParse({ ...registro, observaciones: null }).success).toBe(true);
  });

  it.each(['SUR', 'planta_sur', 'PLANTA SUR', 'A'.repeat(21)])('rechaza el nombre %j', (nombre) =>
    esperarFallaEn(ProyectoRegistroSchema, { ...registro, nombre }, 'nombre'),
  );

  it('acepta los bordes de 4 y 20 caracteres', () => {
    expect(ProyectoRegistroSchema.safeParse({ ...registro, nombre: 'PLAN' }).success).toBe(true);
    expect(ProyectoRegistroSchema.safeParse({ ...registro, nombre: 'A'.repeat(20) }).success).toBe(true);
  });

  it('rechaza cliente no UUID y ubicación vacía', () => {
    esperarFallaEn(ProyectoRegistroSchema, { ...registro, clienteId: 'p1' }, 'clienteId');
    esperarFallaEn(ProyectoRegistroSchema, { ...registro, distrito: '' }, 'distrito');
    esperarFallaEn(ProyectoRegistroSchema, { ...registro, contactoTelefono: '12' }, 'contactoTelefono');
  });
});

describe('Personas naturales bajo el cliente VARIOS (spec §7.1)', () => {
  it('la sede admite el DNI de 8 dígitos de la persona natural, opcional en el contrato', () => {
    expect(ProyectoRegistroSchema.parse({ ...registro, dniPersona: '45891234' }).dniPersona).toBe('45891234');
    expect(ProyectoRegistroSchema.safeParse({ ...registro, dniPersona: null }).success).toBe(true);
    esperarFallaEn(ProyectoRegistroSchema, { ...registro, dniPersona: '4589123' }, 'dniPersona');
    esperarFallaEn(ProyectoActualizacionSchema, { dniPersona: '4589123A' }, 'dniPersona');
    expect(ProyectoActualizacionSchema.safeParse({ dniPersona: '45891234' }).success).toBe(true);
  });

  it('el cliente VARIOS tiene el código reservado 12345678910 y el código corto VARIOS', () => {
    expect(CLIENTE_VARIOS).toEqual({ ruc: '12345678910', codigoCorto: 'VARIOS' });
    expect(esClienteVarios({ codigoCorto: 'VARIOS' })).toBe(true);
    expect(esClienteVarios({ codigoCorto: 'KAPPA' })).toBe(false);
  });
});

describe('ProyectoDetalleSchema', () => {
  const detalle = { ...registro, id: '22222222-2222-2222-2222-222222222222', estado: 'INACTIVO' };

  it('acepta una sede persistida y tolera nombres históricos de 3 a 50 caracteres', () => {
    expect(ProyectoDetalleSchema.safeParse(detalle).success).toBe(true);
    expect(ProyectoDetalleSchema.safeParse({ ...detalle, nombre: 'ABC' }).success).toBe(true);
    expect(ProyectoDetalleSchema.safeParse({ ...detalle, nombre: 'A'.repeat(50) }).success).toBe(true);
    esperarFallaEn(ProyectoDetalleSchema, { ...detalle, nombre: 'A'.repeat(51) }, 'nombre');
  });
});

describe('ProyectoSchema (contrato original)', () => {
  it('sigue aceptando la forma resumida original', () => {
    const ok = ProyectoSchema.safeParse({
      id: '22222222-2222-2222-2222-222222222222',
      clienteId: '11111111-1111-1111-1111-111111111111',
      nombre: 'PLANTA',
      direccion: 'Av. Industrial 1',
      estado: 'ACTIVO',
    });
    expect(ok.success).toBe(true);
  });
});

describe('ProyectoActualizacionSchema', () => {
  it('acepta actualización parcial válida', () => {
    const res = ProyectoActualizacionSchema.safeParse({
      nombre: 'PLANTA_NORTE_2',
      contactoTelefono: '958999888',
    });
    expect(res.success).toBe(true);
  });

  it('rechaza nombre con formato inválido en actualización', () => {
    esperarFallaEn(ProyectoActualizacionSchema, { nombre: 'planta baja' }, 'nombre');
  });

  it('spec §7.2: un nombre nuevo o cambiado cumple la misma regla del alta (4 a 20 caracteres)', () => {
    esperarFallaEn(ProyectoActualizacionSchema, { nombre: 'ABC' }, 'nombre');
    esperarFallaEn(ProyectoActualizacionSchema, { nombre: 'A'.repeat(21) }, 'nombre');
    expect(ProyectoActualizacionSchema.safeParse({ nombre: 'ABCD' }).success).toBe(true);
    expect(ProyectoActualizacionSchema.safeParse({ nombre: 'A'.repeat(20) }).success).toBe(true);
    // Sin nombre, una sede histórica de nombre largo se sigue editando.
    expect(ProyectoActualizacionSchema.safeParse({ contactoTelefono: '958999888' }).success).toBe(true);
  });
});

describe('Montos y presupuestos opcionales en proyectos/sedes (GAF-105)', () => {
  it('acepta montoPresupuestado opcional con moneda PEN o USD', () => {
    expect(
      ProyectoRegistroSchema.safeParse({
        ...registro,
        montoPresupuestado: 35000,
        moneda: 'PEN',
      }).success,
    ).toBe(true);
  });

  it('permite dejar el presupuesto vacío o nulo sin errores', () => {
    expect(
      ProyectoRegistroSchema.safeParse({
        ...registro,
        montoPresupuestado: null,
        moneda: null,
      }).success,
    ).toBe(true);
  });

  it('rechaza presupuestos negativos o monedas inválidas', () => {
    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, montoPresupuestado: -50, moneda: 'PEN' },
      'montoPresupuestado',
    );
    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, moneda: 'ARS' },
      'moneda',
    );
  });

  it('acota el presupuesto al máximo de NUMERIC(12, 2) y rechaza valores no finitos (F1)', () => {
    expect(
      ProyectoRegistroSchema.safeParse({
        ...registro,
        montoPresupuestado: MONTO_MAXIMO,
        moneda: 'PEN',
      }).success,
    ).toBe(true);

    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, montoPresupuestado: 10_000_000_000, moneda: 'PEN' },
      'montoPresupuestado',
    );
    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, montoPresupuestado: Number.POSITIVE_INFINITY, moneda: 'PEN' },
      'montoPresupuestado',
    );
    esperarFallaEn(
      ProyectoActualizacionSchema,
      { montoPresupuestado: 10_000_000_000, moneda: 'USD' },
      'montoPresupuestado',
    );
  });

  it('valida la consistencia cruzada entre montoPresupuestado y moneda (F2)', () => {
    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, montoPresupuestado: 1000 },
      'moneda',
    );
    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, montoPresupuestado: 1000, moneda: null },
      'moneda',
    );
    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, moneda: 'PEN' },
      'moneda',
    );
    esperarFallaEn(
      ProyectoRegistroSchema,
      { ...registro, montoPresupuestado: null, moneda: 'USD' },
      'moneda',
    );
    esperarFallaEn(
      ProyectoDetalleSchema,
      { ...registro, id: '22222222-2222-2222-2222-222222222222', estado: 'ACTIVO', montoPresupuestado: 500 },
      'moneda',
    );
    esperarFallaEn(
      ProyectoActualizacionSchema,
      { montoPresupuestado: 500, moneda: null },
      'moneda',
    );
    esperarFallaEn(
      ProyectoActualizacionSchema,
      { montoPresupuestado: null, moneda: 'PEN' },
      'moneda',
    );
    expect(
      ProyectoActualizacionSchema.safeParse({ montoPresupuestado: null, moneda: null }).success,
    ).toBe(true);
  });
});

describe('proyecto: monto con más de 2 decimales', () => {
  it('rechaza montoPresupuestado con 3 decimales en el registro y en la actualización, señalando el campo', () => {
    esperarFallaEn(ProyectoRegistroSchema, { ...registro, montoPresupuestado: 10.999, moneda: 'PEN' }, 'montoPresupuestado');
    esperarFallaEn(ProyectoActualizacionSchema, { montoPresupuestado: 10.999, moneda: 'PEN' }, 'montoPresupuestado');
  });

  it('acepta montoPresupuestado con 2 decimales', () => {
    expect(ProyectoRegistroSchema.safeParse({ ...registro, montoPresupuestado: 10.99, moneda: 'PEN' }).success).toBe(true);
  });
});
