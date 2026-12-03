import { convertirAUnidadDelInsumo, normalizarUnidad } from './conversion-unidades';

describe('normalizarUnidad', () => {
  it.each([
    ['ml', 'ML'],
    [' mL ', 'ML'],
    ['cc', 'ML'],
    ['L', 'L'],
    ['lt', 'L'],
    ['litros', 'L'],
    ['g', 'G'],
    ['gr', 'G'],
    ['gramos', 'G'],
    ['kg', 'KG'],
    ['Kilos', 'KG'],
    ['sobre', 'SOBRE'],
    ['sobres', 'SOBRE'],
    ['bloque', 'BLOQUE'],
    ['bloques', 'BLOQUE'],
    ['unidad', 'UNIDAD'],
    ['und.', 'UNIDAD'],
    ['unidades', 'UNIDAD'],
  ])('%s se reconoce como %s', (texto, unidad) => {
    expect(normalizarUnidad(texto)).toBe(unidad);
  });

  it('una unidad desconocida no se reconoce', () => {
    expect(normalizarUnidad('galones')).toBeNull();
    expect(normalizarUnidad('')).toBeNull();
  });
});

describe('convertirAUnidadDelInsumo', () => {
  it('sin unidad registrada (consumos previos a GAF-108) se asume la unidad del insumo', () => {
    expect(convertirAUnidadDelInsumo(2.5, null, 'L')).toEqual({ ok: true, cantidad: 2.5 });
    expect(convertirAUnidadDelInsumo(2.5, undefined, 'KG')).toEqual({ ok: true, cantidad: 2.5 });
  });

  it('convierte entre ml y L, y entre g y kg', () => {
    expect(convertirAUnidadDelInsumo(250, 'ml', 'L')).toEqual({ ok: true, cantidad: 0.25 });
    expect(convertirAUnidadDelInsumo(1.5, 'L', 'ML')).toEqual({ ok: true, cantidad: 1500 });
    expect(convertirAUnidadDelInsumo(750, 'g', 'KG')).toEqual({ ok: true, cantidad: 0.75 });
    expect(convertirAUnidadDelInsumo(0.2, 'kg', 'G')).toEqual({ ok: true, cantidad: 200 });
  });

  it('redondea a 3 decimales, la precisión del kardex', () => {
    expect(convertirAUnidadDelInsumo(1, 'ml', 'L')).toEqual({ ok: true, cantidad: 0.001 });
    expect(convertirAUnidadDelInsumo(0.4, 'ml', 'L')).toEqual({ ok: true, cantidad: 0 });
  });

  it('las unidades de conteo solo se aceptan iguales', () => {
    expect(convertirAUnidadDelInsumo(3, 'bloques', 'BLOQUE')).toEqual({ ok: true, cantidad: 3 });
    expect(convertirAUnidadDelInsumo(3, 'sobre', 'BLOQUE')).toMatchObject({ ok: false });
    expect(convertirAUnidadDelInsumo(3, 'unidad', 'KG')).toMatchObject({ ok: false });
  });

  it('no convierte volumen a masa ni una unidad desconocida, y explica por qué', () => {
    expect(convertirAUnidadDelInsumo(30, 'ml', 'KG')).toEqual({ ok: false, motivo: 'La unidad ml no se puede convertir a KG' });
    expect(convertirAUnidadDelInsumo(1, 'galones', 'L')).toEqual({ ok: false, motivo: 'Unidad no reconocida: galones' });
  });
});
