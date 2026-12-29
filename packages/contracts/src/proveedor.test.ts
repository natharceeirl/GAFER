import { describe, expect, it } from 'vitest';
import { mismoProveedor, ProveedorActualizacionSchema, ProveedorRegistroSchema } from './proveedor';

describe('proveedor', () => {
  it('solo exige la razón social y limpia sus espacios', () => {
    expect(ProveedorRegistroSchema.parse({ razonSocial: '  Agro   Demo S.A.C. ' })).toEqual({ razonSocial: 'Agro Demo S.A.C.' });
    expect(ProveedorRegistroSchema.safeParse({ razonSocial: '   ' }).success).toBe(false);
    expect(ProveedorRegistroSchema.safeParse({}).success).toBe(false);
    expect(ProveedorRegistroSchema.safeParse({ razonSocial: 'x'.repeat(151) }).success).toBe(false);
  });

  it('valida RUC, teléfono y correo cuando se indican', () => {
    const base = { razonSocial: 'Agro Demo' };
    expect(ProveedorRegistroSchema.safeParse({ ...base, ruc: '20508565446', contactoTelefono: '958 123 456', contactoCorreo: 'ventas@demo.pe' }).success).toBe(true);
    expect(ProveedorRegistroSchema.safeParse({ ...base, ruc: null, contactoTelefono: null, contactoCorreo: null, contactoNombre: null }).success).toBe(true);
    for (const malo of [{ ruc: '20508565440' }, { contactoTelefono: '123' }, { contactoCorreo: 'ventas@' }]) {
      expect(ProveedorRegistroSchema.safeParse({ ...base, ...malo }).success).toBe(false);
    }
  });

  it('el estado solo se cambia en la edición', () => {
    expect(ProveedorActualizacionSchema.parse({ estado: 'INACTIVO' })).toEqual({ estado: 'INACTIVO' });
    expect(ProveedorActualizacionSchema.safeParse({ estado: 'BORRADO' }).success).toBe(false);
    expect(ProveedorRegistroSchema.parse({ razonSocial: 'A', estado: 'INACTIVO' })).toEqual({ razonSocial: 'A' });
  });

  it('reconoce el mismo proveedor con otras mayúsculas o espacios', () => {
    expect(mismoProveedor(' AGRO  demo', 'Agro Demo ')).toBe(true);
    expect(mismoProveedor('Agro Demo', 'Agro Demo 2')).toBe(false);
  });
});
