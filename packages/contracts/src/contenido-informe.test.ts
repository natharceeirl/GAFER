import { describe, expect, it } from 'vitest';
import { ContenidoInformeSchema, ImagenInformeSchema } from './contenido-informe';

describe('Áreas del servicio en el informe', () => {
  const esquema = ContenidoInformeSchema.shape.servicio;
  const servicio = { tipo: 'DRT', fecha: null, horaInicio: null, horaFin: null, areas: null, areaSegunContrato: false };

  it.each([
    {},
    { areaTotalM2: null, areaTratadaM2: null },
    { areaTotalM2: 500 },
    { areaTratadaM2: 0 },
  ])('conserva las áreas recibidas %j', (areas) => {
    const datos = { ...servicio, ...areas };
    expect(esquema.parse(datos)).toStrictEqual(datos);
  });
});

describe('Imagen del informe', () => {
  const foto = { id: 'foto', tipo: 'PHOTO', etiqueta: 'Foto 1', capturadaEn: null, pendiente: true };

  it('admite fotos y firmas sin incluir claves de almacenamiento', () => {
    expect(ImagenInformeSchema.parse({ ...foto, storageKey: 'clave-interna' })).toEqual(foto);
    expect(ImagenInformeSchema.safeParse({ ...foto, tipo: 'SIGNATURE' }).success).toBe(true);
    expect(ImagenInformeSchema.safeParse({ ...foto, tipo: 'PLAN' }).success).toBe(false);
  });
});
