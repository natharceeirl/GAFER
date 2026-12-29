import { describe, expect, it } from 'vitest';
import { ClienteActualizacionSchema, ClienteDetalleSchema, ClienteRegistroSchema, ClienteSchema } from './cliente';
import { esperarFallaEn } from './pruebas';

const registro = {
  razonSocial: 'Kappa Renovación S.A.',
  ruc: '20508565438',
  codigoCorto: 'KAPPA',
  direccionFiscal: 'Av. Las Palmas 123, Mollendo',
  giroNegocio: 'Generación eléctrica',
  contactoNombre: 'Carlos Ramos',
  contactoCargo: 'Jefe de SSOMA',
  contactoTelefono: '958123456',
  contactoCorreo: 'cramos@kappa.pe',
};

const detalle = { ...registro, id: '11111111-1111-1111-1111-111111111111', estado: 'ACTIVO' };

describe.each([
  { nombre: 'ClienteSchema', esquema: ClienteSchema, datos: { ...detalle, rucODni: registro.ruc } },
  { nombre: 'ClienteRegistroSchema', esquema: ClienteRegistroSchema, datos: registro },
  { nombre: 'ClienteDetalleSchema', esquema: ClienteDetalleSchema, datos: detalle },
])('código corto en $nombre', ({ esquema, datos }) => {
  it.each(['ABC', 'ABCDE12345ABCDE12345', 'VET-INSTAL', 'SIGMA_1'])('acepta %j', (codigoCorto) => {
    expect(esquema.parse({ ...datos, codigoCorto }).codigoCorto).toBe(codigoCorto);
  });

  it.each(['AB', 'ABCDE12345ABCDE123456', 'kappa', 'KALL PA', 'KALL.PA'])('rechaza %j', (codigoCorto) => {
    esperarFallaEn(esquema, { ...datos, codigoCorto }, 'codigoCorto');
  });
});

describe('ClienteRegistroSchema (Spec §7.1)', () => {
  it('acepta un cliente válido, con o sin campos extra', () => {
    expect(ClienteRegistroSchema.safeParse(registro).success).toBe(true);
    expect(ClienteRegistroSchema.safeParse({ ...registro, camposExtra: { sector: 'energía' } }).success).toBe(true);
  });

  it('rechaza un RUC que no tiene 11 dígitos', () => esperarFallaEn(ClienteRegistroSchema, { ...registro, ruc: '2050856' }, 'ruc'));

  it('rechaza correo inválido y razón social vacía', () => {
    esperarFallaEn(ClienteRegistroSchema, { ...registro, contactoCorreo: 'sin-arroba' }, 'contactoCorreo');
    esperarFallaEn(ClienteRegistroSchema, { ...registro, razonSocial: '' }, 'razonSocial');
  });

  it('rechaza un dato sin dirección fiscal', () => {
    const { direccionFiscal: _omitida, ...sinDireccion } = registro;
    esperarFallaEn(ClienteRegistroSchema, sinDireccion, 'direccionFiscal');
  });
});

describe('teléfonos y correos adicionales (camposExtra)', () => {
  const casos: [string, unknown, boolean][] = [
    ['teléfonos válidos', { telefonosAdicionales: ['987 654 321', '+51 959 123 456', '054 123 456'] }, true],
    ['listas vacías', { telefonosAdicionales: [], correosAdicionales: [] }, true],
    ['un teléfono incompleto', { telefonosAdicionales: ['987654321', '123'] }, false],
    ['un teléfono que no es una lista', { telefonosAdicionales: '987654321' }, false],
    ['un correo sin arroba', { correosAdicionales: ['sin-arroba'] }, false],
  ];
  it.each(casos)('%s', (_, camposExtra, valido) => {
    expect(ClienteRegistroSchema.safeParse({ ...registro, camposExtra }).success).toBe(valido);
    expect(ClienteActualizacionSchema.safeParse({ camposExtra }).success).toBe(valido);
  });

  it('conserva los demás campos y no impide leer un cliente antiguo con un teléfono mal escrito', () => {
    const camposExtra = { sector: 'energía', telefonosAdicionales: ['987654321'] };
    expect(ClienteRegistroSchema.parse({ ...registro, camposExtra }).camposExtra).toEqual(camposExtra);
    expect(ClienteDetalleSchema.safeParse({ ...detalle, camposExtra: { telefonosAdicionales: ['123'] } }).success).toBe(true);
  });
});

describe('ClienteDetalleSchema', () => {
  it('acepta un cliente persistido', () => expect(ClienteDetalleSchema.safeParse(detalle).success).toBe(true));

  it('rechaza id no UUID y estado desconocido', () => {
    esperarFallaEn(ClienteDetalleSchema, { ...detalle, id: 'c1' }, 'id');
    esperarFallaEn(ClienteDetalleSchema, { ...detalle, estado: 'SUSPENDIDO' }, 'estado');
  });

  it('ignora campos que una versión futura del servidor agregue (compatibilidad hacia atrás)', () => {
    const res = ClienteDetalleSchema.safeParse({ ...detalle, campoNuevo: 1 });
    expect(res.success).toBe(true);
  });
});

describe('ClienteActualizacionSchema', () => {
  it('acepta cualquier subconjunto de los datos editables, incluso vacío', () => {
    expect(ClienteActualizacionSchema.safeParse({}).success).toBe(true);
    expect(ClienteActualizacionSchema.safeParse({ razonSocial: 'Kappa S.A.C.', contactoCorreo: 'nuevo@kappa.pe' }).success).toBe(true);
    expect(ClienteActualizacionSchema.safeParse({ camposExtra: { sector: 'energía' } }).success).toBe(true);
  });

  it('descarta el RUC y el código corto, que no se editan después del alta', () => {
    const res = ClienteActualizacionSchema.parse({ razonSocial: 'Kappa S.A.C.', ruc: '20508565438', codigoCorto: 'OTRO' });
    expect(res).toEqual({ razonSocial: 'Kappa S.A.C.' });
  });

  it('mantiene las reglas del alta en los campos que llegan', () => {
    esperarFallaEn(ClienteActualizacionSchema, { razonSocial: '' }, 'razonSocial');
    esperarFallaEn(ClienteActualizacionSchema, { contactoCorreo: 'sin-arroba' }, 'contactoCorreo');
    esperarFallaEn(ClienteActualizacionSchema, { contactoTelefono: '12345' }, 'contactoTelefono');
  });
});
