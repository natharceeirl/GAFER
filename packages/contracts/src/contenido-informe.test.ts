import { describe, expect, it } from 'vitest';
import { ImagenInformeSchema } from './contenido-informe';

describe('Imagen del informe', () => {
  const foto = { id: 'foto', tipo: 'PHOTO', etiqueta: 'Foto 1', capturadaEn: null, pendiente: true };

  it('admite fotos y firmas sin incluir claves de almacenamiento', () => {
    expect(ImagenInformeSchema.parse({ ...foto, storageKey: 'clave-interna' })).toEqual(foto);
    expect(ImagenInformeSchema.safeParse({ ...foto, tipo: 'SIGNATURE' }).success).toBe(true);
    expect(ImagenInformeSchema.safeParse({ ...foto, tipo: 'PLAN' }).success).toBe(false);
  });
});
