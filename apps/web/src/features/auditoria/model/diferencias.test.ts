import { describe, expect, it } from 'vitest';
import { diferenciasDeEvento, textoDeValor } from './diferencias';

describe('diferenciasDeEvento (GAF-75)', () => {
  it('compara campo por campo y marca lo modificado, lo agregado, lo quitado y lo que no cambió', () => {
    const filas = diferenciasDeEvento(
      { razonSocial: 'Kappa', estado: 'ACTIVO', contacto: 'Ana' },
      { razonSocial: 'Kappa S.A.', estado: 'ACTIVO', telefono: '958123456' },
    );

    expect(filas).toEqual([
      { campo: 'contacto', anterior: 'Ana', nuevo: null, cambio: 'quitado' },
      { campo: 'estado', anterior: 'ACTIVO', nuevo: 'ACTIVO', cambio: 'igual' },
      { campo: 'razonSocial', anterior: 'Kappa', nuevo: 'Kappa S.A.', cambio: 'modificado' },
      { campo: 'telefono', anterior: null, nuevo: '958123456', cambio: 'agregado' },
    ]);
  });

  it('sin valor anterior (un alta) todo lo nuevo figura como agregado', () => {
    expect(diferenciasDeEvento(null, { estado: 'PENDIENTE' })).toEqual([
      { campo: 'estado', anterior: null, nuevo: 'PENDIENTE', cambio: 'agregado' },
    ]);
  });

  it('compara objetos y listas por su contenido, no por referencia', () => {
    const filas = diferenciasDeEvento({ items: ['a', 'b'], director: { nombre: 'X' } }, { items: ['a', 'b'], director: { nombre: 'Y' } });

    expect(filas.map((f) => [f.campo, f.cambio])).toEqual([
      ['director', 'modificado'],
      ['items', 'igual'],
    ]);
  });

  it('un cambio de un solo campo ({ campo, valor }) es una fila con el nombre del campo y sus valores', () => {
    expect(diferenciasDeEvento({ campo: 'conclusiones', valor: 'Antes' }, { campo: 'conclusiones', valor: 'Después' })).toEqual([
      { campo: 'conclusiones', anterior: 'Antes', nuevo: 'Después', cambio: 'modificado' },
    ]);
  });

  it('en la forma { campo, valor } un valor ausente cuenta como vacío y no deja la columna en blanco', () => {
    expect(diferenciasDeEvento({ campo: 'observaciones' }, { campo: 'observaciones', valor: 'Nueva' })).toEqual([
      { campo: 'observaciones', anterior: null, nuevo: 'Nueva', cambio: 'modificado' },
    ]);
    expect(diferenciasDeEvento({ campo: 'fotos', valor: ['a'] }, { campo: 'fotos', valor: ['a'] })).toEqual([
      { campo: 'fotos', anterior: ['a'], nuevo: ['a'], cambio: 'igual' },
    ]);
  });

  it('sin valores no hay filas', () => {
    expect(diferenciasDeEvento(null, null)).toEqual([]);
  });
});

describe('textoDeValor', () => {
  it('muestra textos tal cual, números y booleanos como texto, y objetos como JSON', () => {
    expect(textoDeValor('Kappa')).toBe('Kappa');
    expect(textoDeValor(12.5)).toBe('12.5');
    expect(textoDeValor(true)).toBe('Sí');
    expect(textoDeValor(false)).toBe('No');
    expect(textoDeValor(['a', 'b'])).toBe('a, b');
    expect(textoDeValor(null)).toBe('(vacío)');
    expect(textoDeValor('')).toBe('(vacío)');
  });
});

describe('textoDeValor con objetos y listas', () => {
  it('un objeto se muestra como "clave: valor" por línea', () => {
    expect(textoDeValor({ producto: 'Producto Demo', incluidos: ['FICHA_TECNICA', 'HOJA_MSDS'], activo: true })).toBe(
      'producto: Producto Demo\nincluidos: FICHA_TECNICA, HOJA_MSDS\nactivo: Sí',
    );
  });

  it('puede nombrar las propiedades en español, también dentro de listas', () => {
    const nombrar = (clave: string) => clave.toUpperCase();
    expect(textoDeValor({ a: { b: 1 } }, nombrar)).toBe('A: B: 1');
    expect(textoDeValor([{ a: 1, c: [2] }], nombrar)).toBe('• A: 1; C: 2');
  });

  it('una lista de objetos se muestra elemento por elemento', () => {
    expect(textoDeValor([{ nombre: 'Ana', rol: 'TECNICO' }, { nombre: 'Luis' }])).toBe('• nombre: Ana; rol: TECNICO\n• nombre: Luis');
  });

  it('una lista u objeto vacíos cuentan como vacíos', () => {
    expect(textoDeValor([])).toBe('(vacío)');
    expect(textoDeValor({})).toBe('(vacío)');
  });
});
