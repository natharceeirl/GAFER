import { describe, expect, it } from 'vitest';
import {
  CategoriaToxicologicaSchema,
  DIAS_AVISO_VENCIMIENTO_REGISTRO,
  ETIQUETAS_CATEGORIA_TOXICOLOGICA,
  InsumoActualizacionSchema,
  InsumoRegistroSchema,
  InsumoSchema,
  vigenciaRegistro,
} from './catalogos';
import { esperarFallaEn } from './pruebas';

/** Datos ficticios: nunca se copian productos, registros ni titulares reales de las fichas del cliente. */
const base = {
  id: '11111111-1111-1111-1111-111111111111',
  nombreComercial: 'Producto Demo 20 EC',
  principioActivo: 'Ingrediente Demo A',
  presentacion: 'LIQUIDO',
  unidadMedida: 'L',
  registroDigesa: 'DIGESA-0000-DEMO',
  concentracion: '20%',
  dosisEstandar: '5 ml por litro de agua',
  fichaTecnicaKey: 'insumos/demo/ficha.pdf',
  hojaMsdsKey: 'insumos/demo/msds.pdf',
  resolucionKey: 'insumos/demo/resolucion.pdf',
  estado: 'ACTIVO',
};

const ficha = {
  resolucionRegistro: 'R.D. N° 0000-2026/DEMO/SA',
  fechaVencimientoRegistro: '2029-06-20',
  categoriaToxicologica: 'II',
  antidoto: 'No tiene antídoto específico; tratamiento sintomático.',
  periodoReingreso: '2 a 4 horas',
  ingredientesActivos: [
    { nombre: 'Ingrediente Demo A', concentracion: '20%' },
    { nombre: 'Sinergista Demo', concentracion: '2%' },
  ],
  formulacion: 'Concentrado Emulsionable (EC)',
  grupoQuimico: 'Grupo Demo',
  modoAccion: 'IRAC 0Z (demo)',
  claseUso: 'Uso industrial y salud pública',
  titularRegistro: 'Titular Demo S.A.C.',
  presentacionesComerciales: ['1 L', '4 L'],
};

describe('Ficha técnica del insumo', () => {
  it('un insumo sin ficha técnica sigue siendo válido (todo es opcional)', () => {
    expect(InsumoSchema.safeParse(base).success).toBe(true);
  });

  it.each(['LIQUIDO', 'ESPUMA_2', 'A1', 'A'.repeat(40)])('acepta la presentación %j al leer, registrar y actualizar', (presentacion) => {
    expect(InsumoSchema.parse({ ...base, presentacion }).presentacion).toBe(presentacion);
    expect(InsumoRegistroSchema.parse({ ...base, presentacion }).presentacion).toBe(presentacion);
    expect(InsumoActualizacionSchema.parse({ presentacion })).toEqual({ presentacion });
  });

  it.each(['', 'A', 'A'.repeat(41), 'espuma', 'ESPUMA-2', ' ESPUMA_2'])('rechaza la presentación %j al leer, registrar y actualizar', (presentacion) => {
    esperarFallaEn(InsumoSchema, { ...base, presentacion }, 'presentacion');
    esperarFallaEn(InsumoRegistroSchema, { ...base, presentacion }, 'presentacion');
    esperarFallaEn(InsumoActualizacionSchema, { presentacion }, 'presentacion');
  });

  it('acepta la ficha técnica completa y los campos en nulo', () => {
    expect(InsumoSchema.safeParse({ ...base, ...ficha }).success).toBe(true);
    const nulos = Object.fromEntries(
      ['resolucionRegistro', 'fechaVencimientoRegistro', 'categoriaToxicologica', 'antidoto', 'periodoReingreso', 'formulacion', 'grupoQuimico', 'modoAccion', 'claseUso', 'titularRegistro'].map((k) => [k, null]),
    );
    expect(InsumoSchema.safeParse({ ...base, ...nulos }).success).toBe(true);
  });

  it('la categoría toxicológica es una de las clases de la OMS', () => {
    expect(CategoriaToxicologicaSchema.options).toEqual(['IA', 'IB', 'II', 'III', 'U']);
    esperarFallaEn(InsumoSchema, { ...base, categoriaToxicologica: 'IV' }, 'categoriaToxicologica');
  });

  it('el vencimiento del registro es una fecha AAAA-MM-DD que existe', () => {
    esperarFallaEn(InsumoSchema, { ...base, fechaVencimientoRegistro: '20-06-2029' }, 'fechaVencimientoRegistro');
    esperarFallaEn(InsumoSchema, { ...base, fechaVencimientoRegistro: '2029-02-30' }, 'fechaVencimientoRegistro');
  });

  it('cada ingrediente activo lleva nombre y concentración', () => {
    esperarFallaEn(InsumoRegistroSchema, { ...base, ingredientesActivos: [{ nombre: '', concentracion: '1%' }] }, 'ingredientesActivos.0.nombre');
    esperarFallaEn(InsumoRegistroSchema, { ...base, ingredientesActivos: [{ nombre: 'Demo' }] }, 'ingredientesActivos.0.concentracion');
  });

  it('las presentaciones comerciales no admiten textos vacíos', () => {
    esperarFallaEn(InsumoRegistroSchema, { ...base, presentacionesComerciales: ['1 L', ' '] }, 'presentacionesComerciales.1');
  });

  describe('largo máximo de los textos, igual al de su columna en la base (migración 010)', () => {
    const LARGOS = {
      resolucionRegistro: 150,
      periodoReingreso: 150,
      formulacion: 150,
      grupoQuimico: 150,
      titularRegistro: 150,
      claseUso: 250,
    } as const;

    for (const [campo, largo] of Object.entries(LARGOS)) {
      it(`${campo} admite ${largo} caracteres y rechaza ${largo + 1}`, () => {
        expect(InsumoRegistroSchema.safeParse({ ...base, [campo]: 'x'.repeat(largo) }).success).toBe(true);
        esperarFallaEn(InsumoRegistroSchema, { ...base, [campo]: 'x'.repeat(largo + 1) }, campo);
        esperarFallaEn(InsumoActualizacionSchema, { [campo]: 'x'.repeat(largo + 1) }, campo);
      });
    }

    it('antídoto y modo de acción son TEXT en la base: no tienen tope', () => {
      expect(InsumoRegistroSchema.safeParse({ ...base, antidoto: 'x'.repeat(2000), modoAccion: 'x'.repeat(2000) }).success).toBe(true);
    });
  });

  it('la edición acepta solo los campos de la ficha que cambian', () => {
    expect(InsumoActualizacionSchema.parse({ antidoto: null, categoriaToxicologica: 'III' })).toEqual({ antidoto: null, categoriaToxicologica: 'III' });
  });
});

describe('vigenciaRegistro', () => {
  const hoy = '2026-11-29';

  it('sin fecha de vencimiento no se puede juzgar', () => {
    expect(vigenciaRegistro(null, hoy)).toBe('SIN_FECHA');
    expect(vigenciaRegistro(undefined, hoy)).toBe('SIN_FECHA');
  });

  it('vencido cuando la fecha ya pasó; el mismo día todavía vale', () => {
    expect(vigenciaRegistro('2026-11-28', hoy)).toBe('VENCIDO');
    expect(vigenciaRegistro('2026-11-29', hoy)).toBe('POR_VENCER');
  });

  it(`por vencer dentro de los próximos ${DIAS_AVISO_VENCIMIENTO_REGISTRO} días`, () => {
    expect(DIAS_AVISO_VENCIMIENTO_REGISTRO).toBe(90);
    expect(vigenciaRegistro('2027-02-27', hoy)).toBe('POR_VENCER');
    expect(vigenciaRegistro('2027-02-28', hoy)).toBe('VIGENTE');
  });

  it('el aviso se puede ajustar', () => {
    expect(vigenciaRegistro('2026-12-15', hoy, 10)).toBe('VIGENTE');
  });
});

describe('ETIQUETAS_CATEGORIA_TOXICOLOGICA', () => {
  it('nombra cada clase OMS con su código y su grado de peligro', () => {
    expect(ETIQUETAS_CATEGORIA_TOXICOLOGICA).toEqual({
      IA: 'Ia — Extremadamente peligroso',
      IB: 'Ib — Altamente peligroso',
      II: 'II — Moderadamente peligroso',
      III: 'III — Ligeramente peligroso',
      U: 'U — Improbable que presente peligro agudo',
    });
  });
});
