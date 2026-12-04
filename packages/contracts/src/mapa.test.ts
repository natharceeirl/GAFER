import { describe, expect, it } from 'vitest';
import {
  CrearPlanoSchema,
  ImagenDelPlanoSchema,
  LIMITES_IMAGEN_PLANO,
  LIMITES_MAPA,
  PlanoSchema,
  RegistrarVisitaMapaSchema,
  SolicitarSubidaImagenPlanoSchema,
  UbicarEstacionEnImagenSchema,
} from './mapa';
import { esperarFallaEn } from './pruebas';

const estacion = {
  estacionId: '11111111-1111-4111-8111-111111111111',
  numero: 1,
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 10, y: 20 },
  instalada: true,
  reubicada: false,
  inspeccion: null,
} as const;

const inspeccion = {
  tipoCebo: 'Bloque',
  cantidadGramos: 20,
  lote: 'L-1',
  vencimiento: '2027-01-01',
  huboConsumo: false,
  estadoFisico: 'BUENAS_CONDICIONES',
} as const;

describe('LIMITES_MAPA', () => {
  it('fija 20 planos por proyecto y 100 estaciones por plano (§5.1)', () => {
    expect(LIMITES_MAPA).toEqual({ planosPorProyecto: 20, estacionesPorPlano: 100 });
  });
});

describe('CrearPlanoSchema', () => {
  it('acepta un plano con nombre y terreno', () => {
    const r = CrearPlanoSchema.safeParse({ nombre: 'Planta baja', puntos: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], cerrado: true });
    expect(r.success).toBe(true);
  });

  it('rechaza un nombre vacío o un punto que no es número finito', () => {
    expect(CrearPlanoSchema.safeParse({ nombre: '  ', puntos: [], cerrado: false }).success).toBe(false);
    expect(CrearPlanoSchema.safeParse({ nombre: 'A', puntos: [{ x: Infinity, y: 0 }], cerrado: false }).success).toBe(false);
  });
});

describe('RegistrarVisitaMapaSchema', () => {
  it('acepta la visita de instalación sin inspección', () => {
    expect(RegistrarVisitaMapaSchema.safeParse({ estaciones: [estacion] }).success).toBe(true);
  });

  it('exige reubicada e instalada como booleanos con valor por defecto falso', () => {
    const { instalada: _i, reubicada: _r, ...resto } = estacion;
    const r = RegistrarVisitaMapaSchema.parse({ estaciones: [{ ...resto, inspeccion }] });
    expect(r.estaciones[0]).toMatchObject({ instalada: false, reubicada: false });
  });

  it('no admite más de 100 estaciones por plano', () => {
    const muchas = Array.from({ length: 101 }, (_, i) => ({ ...estacion, estacionId: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`, numero: i + 1 }));
    const r = RegistrarVisitaMapaSchema.safeParse({ estaciones: muchas });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain('100');
  });

  it('rechaza un número de estación fuera de 1 a 100 y un tipo desconocido', () => {
    expect(RegistrarVisitaMapaSchema.safeParse({ estaciones: [{ ...estacion, numero: 0 }] }).success).toBe(false);
    expect(RegistrarVisitaMapaSchema.safeParse({ estaciones: [{ ...estacion, numero: 101 }] }).success).toBe(false);
    expect(RegistrarVisitaMapaSchema.safeParse({ estaciones: [{ ...estacion, tipoEstacion: 'JAULA' }] }).success).toBe(false);
  });

  it('GAF-102: acepta opcionalmente el tipo de dispositivo (incluida la trampa sin especificar)', () => {
    expect(RegistrarVisitaMapaSchema.safeParse({ estaciones: [{ ...estacion, tipoDispositivo: 'TRAMPA_GOLPE' }] }).success).toBe(true);
    expect(RegistrarVisitaMapaSchema.safeParse({ estaciones: [{ ...estacion, tipoDispositivo: 'JAULA' }] }).success).toBe(false);
  });

  it('GAF-102: la inspección puede llevar el estado de la planilla', () => {
    const r = RegistrarVisitaMapaSchema.parse({ estaciones: [{ ...estacion, instalada: false, inspeccion: { ...inspeccion, estadoEstacion: 'EXTRAVIADA' } }] });
    expect(r.estaciones[0].inspeccion?.estadoEstacion).toBe('EXTRAVIADA');
  });

  it('la inspección no lleva fecha: la pone el servidor con la de la visita', () => {
    const r = RegistrarVisitaMapaSchema.parse({ estaciones: [{ ...estacion, instalada: false, inspeccion: { ...inspeccion, fecha: '2020-01-01' } }] });
    expect(r.estaciones[0].inspeccion).not.toHaveProperty('fecha');
  });
});

describe('Plano con imagen de fondo (GAF-101)', () => {
  it('solicita la subida de una imagen PNG o JPEG de hasta 10 MB', () => {
    expect(LIMITES_IMAGEN_PLANO.maxBytes).toBe(10 * 1024 * 1024);
    expect(SolicitarSubidaImagenPlanoSchema.safeParse({ contentType: 'image/png', tamanoBytes: 1024 }).success).toBe(true);
    expect(SolicitarSubidaImagenPlanoSchema.safeParse({ contentType: 'image/jpeg', tamanoBytes: LIMITES_IMAGEN_PLANO.maxBytes }).success).toBe(true);
  });

  it('rechaza otros formatos y archivos vacíos o de más de 10 MB', () => {
    esperarFallaEn(SolicitarSubidaImagenPlanoSchema, { contentType: 'image/gif', tamanoBytes: 10 }, 'contentType');
    esperarFallaEn(SolicitarSubidaImagenPlanoSchema, { contentType: 'application/pdf', tamanoBytes: 10 }, 'contentType');
    esperarFallaEn(SolicitarSubidaImagenPlanoSchema, { contentType: 'image/png', tamanoBytes: 0 }, 'tamanoBytes');
    const grande = SolicitarSubidaImagenPlanoSchema.safeParse({ contentType: 'image/png', tamanoBytes: LIMITES_IMAGEN_PLANO.maxBytes + 1 });
    expect(grande.success).toBe(false);
    expect(JSON.stringify(grande.error?.issues)).toContain('10 MB');
  });

  it('la ubicación de una estación es relativa a la imagen: x e y entre 0 y 1', () => {
    expect(UbicarEstacionEnImagenSchema.safeParse({ posicion: { x: 0, y: 1 } }).success).toBe(true);
    expect(UbicarEstacionEnImagenSchema.safeParse({ posicion: { x: 0.25, y: 0.5 } }).success).toBe(true);
    esperarFallaEn(UbicarEstacionEnImagenSchema, { posicion: { x: 1.2, y: 0.5 } }, 'posicion.x');
    esperarFallaEn(UbicarEstacionEnImagenSchema, { posicion: { x: 0.5, y: -0.1 } }, 'posicion.y');
  });

  it('un plano sin imagen sigue siendo válido (la app ya guardó planos sin este campo)', () => {
    const plano = { id: '11111111-1111-4111-8111-111111111111', proyectoId: '22222222-2222-4222-8222-222222222222', nombre: 'P', puntos: [], cerrado: false };
    expect(PlanoSchema.safeParse(plano).success).toBe(true);
    expect(PlanoSchema.safeParse({ ...plano, imagen: null }).success).toBe(true);
    const imagen = {
      version: 1,
      url: 'https://almacen.example/planos/x.png',
      contentType: 'image/png',
      vigenteDesde: '2026-12-01',
      ubicaciones: [{ estacionId: '33333333-3333-4333-8333-333333333333', posicion: { x: 0.5, y: 0.5 } }],
    };
    expect(PlanoSchema.safeParse({ ...plano, imagen }).success).toBe(true);
  });

  it('marca la ubicación tomada de otra versión de la imagen y no la exige en las propias', () => {
    const base = { version: 1, url: 'https://almacen.example/planos/x.png', contentType: 'image/png', vigenteDesde: '2026-12-01' };
    const propia = { estacionId: '33333333-3333-4333-8333-333333333333', posicion: { x: 0.5, y: 0.5 } };
    const heredada = { estacionId: '44444444-4444-4444-8444-444444444444', posicion: { x: 0.1, y: 0.2 }, posicionHeredada: true };
    const leida = ImagenDelPlanoSchema.parse({ ...base, ubicaciones: [propia, heredada] });
    expect(leida.ubicaciones).toEqual([propia, heredada]);
  });
});
