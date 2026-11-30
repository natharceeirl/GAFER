import { Insumo, InsumoProps } from './insumo';

/** Datos ficticios: nunca se copian productos, registros ni titulares reales de las fichas del cliente. */
const base: InsumoProps = {
  nombreComercial: 'Producto Demo 20 EC',
  principioActivo: 'Ingrediente Demo A',
  presentacion: 'LIQUIDO',
  unidadMedida: 'L',
  registroDigesa: 'DIGESA-0000-DEMO',
  concentracion: '20%',
  dosisEstandar: '5 ml por litro',
  fichaTecnicaKey: 'insumos/demo/ficha.pdf',
  hojaMsdsKey: 'insumos/demo/msds.pdf',
};

describe('Insumo — ficha técnica', () => {
  it('sin ficha técnica los campos quedan vacíos (nulo o lista vacía)', () => {
    const insumo = new Insumo(base);
    expect(insumo.fechaVencimientoRegistro).toBeNull();
    expect(insumo.categoriaToxicologica).toBeNull();
    expect(insumo.antidoto).toBeNull();
    expect(insumo.periodoReingreso).toBeNull();
    expect(insumo.resolucionRegistro).toBeNull();
    expect(insumo.ingredientesActivos).toEqual([]);
    expect(insumo.presentacionesComerciales).toEqual([]);
  });

  it('guarda la ficha técnica recortando espacios y tratando el texto vacío como ausente', () => {
    const insumo = new Insumo({
      ...base,
      resolucionRegistro: '  R.D. N° 0000-2026/DEMO  ',
      fechaVencimientoRegistro: '2029-06-20',
      categoriaToxicologica: 'II',
      antidoto: '   ',
      periodoReingreso: ' 2 a 4 horas ',
      ingredientesActivos: [{ nombre: ' Ingrediente Demo A ', concentracion: ' 20% ' }],
      formulacion: 'Concentrado Emulsionable (EC)',
      grupoQuimico: 'Grupo Demo',
      modoAccion: 'IRAC 0Z (demo)',
      claseUso: 'Uso industrial',
      titularRegistro: 'Titular Demo S.A.C.',
      presentacionesComerciales: [' 1 L ', '4 L'],
    });
    expect(insumo.resolucionRegistro).toBe('R.D. N° 0000-2026/DEMO');
    expect(insumo.antidoto).toBeNull();
    expect(insumo.periodoReingreso).toBe('2 a 4 horas');
    expect(insumo.ingredientesActivos).toEqual([{ nombre: 'Ingrediente Demo A', concentracion: '20%' }]);
    expect(insumo.presentacionesComerciales).toEqual(['1 L', '4 L']);
    expect(insumo.categoriaToxicologica).toBe('II');
  });

  it('rechaza un vencimiento que no es una fecha AAAA-MM-DD real', () => {
    expect(() => new Insumo({ ...base, fechaVencimientoRegistro: '20/06/2029' })).toThrow('vencimiento del registro');
    expect(() => new Insumo({ ...base, fechaVencimientoRegistro: '2029-02-30' })).toThrow('vencimiento del registro');
  });

  it('rechaza una categoría toxicológica fuera de la clasificación OMS', () => {
    expect(() => new Insumo({ ...base, categoriaToxicologica: 'IV' as never })).toThrow('categoría toxicológica');
  });

  it('rechaza un ingrediente activo sin nombre o sin concentración', () => {
    expect(() => new Insumo({ ...base, ingredientesActivos: [{ nombre: '', concentracion: '1%' }] })).toThrow('ingrediente activo');
    expect(() => new Insumo({ ...base, ingredientesActivos: [{ nombre: 'Demo', concentracion: ' ' }] })).toThrow('ingrediente activo');
  });

  it('al actualizar cambia solo lo que llega, permite quitar un dato con nulo y valida igual que el alta', () => {
    const insumo = new Insumo({ ...base, antidoto: 'Vitamina K1 (demo)', categoriaToxicologica: 'III' });
    insumo.actualizar({ antidoto: null, periodoReingreso: '12 horas' });
    expect(insumo.antidoto).toBeNull();
    expect(insumo.periodoReingreso).toBe('12 horas');
    expect(insumo.categoriaToxicologica).toBe('III');
    expect(() => insumo.actualizar({ fechaVencimientoRegistro: 'mañana' })).toThrow('vencimiento del registro');
    expect(() => insumo.actualizar({ categoriaToxicologica: 'X' as never })).toThrow('categoría toxicológica');
  });

  describe('largo máximo de los textos (columnas VARCHAR de la migración 010)', () => {
    const LARGOS = {
      resolucionRegistro: 150,
      periodoReingreso: 150,
      formulacion: 150,
      grupoQuimico: 150,
      titularRegistro: 150,
      claseUso: 250,
    } as const;

    for (const [campo, largo] of Object.entries(LARGOS)) {
      it(`${campo}: admite ${largo} caracteres y rechaza ${largo + 1} en el alta y al actualizar`, () => {
        expect((new Insumo({ ...base, [campo]: 'x'.repeat(largo) }) as unknown as Record<string, string>)[campo]).toHaveLength(largo);
        expect(() => new Insumo({ ...base, [campo]: 'x'.repeat(largo + 1) })).toThrow(new RegExp(`${largo} caracteres`));
        const insumo = new Insumo(base);
        expect(() => insumo.actualizar({ [campo]: 'x'.repeat(largo + 1) })).toThrow(new RegExp(`${largo} caracteres`));
        expect((insumo as unknown as Record<string, unknown>)[campo]).toBeNull();
      });
    }

    it('cuenta el largo después de recortar los espacios', () => {
      expect(new Insumo({ ...base, formulacion: `  ${'x'.repeat(150)}  ` }).formulacion).toHaveLength(150);
    });
  });

  it('informa la vigencia del registro a una fecha', () => {
    expect(new Insumo(base).vigenciaRegistro('2026-11-29')).toBe('SIN_FECHA');
    expect(new Insumo({ ...base, fechaVencimientoRegistro: '2026-11-01' }).vigenciaRegistro('2026-11-29')).toBe('VENCIDO');
    expect(new Insumo({ ...base, fechaVencimientoRegistro: '2027-01-15' }).vigenciaRegistro('2026-11-29')).toBe('POR_VENCER');
    expect(new Insumo({ ...base, fechaVencimientoRegistro: '2029-06-20' }).vigenciaRegistro('2026-11-29')).toBe('VIGENTE');
  });
});
