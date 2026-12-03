import { describe, expect, it } from 'vitest';
import { diferenciasDeEvento, textoDeValor } from './diferencias';

describe('diferenciasDeEvento (GAF-75)', () => {
  it('compara campo por campo y marca lo modificado, lo agregado, lo quitado y lo que no cambió', () => {
    const filas = diferenciasDeEvento(
      { razonSocial: 'Kallpa', estado: 'ACTIVO', contacto: 'Ana' },
      { razonSocial: 'Kallpa S.A.', estado: 'ACTIVO', telefono: '958123456' },
    );

    expect(filas).toEqual([
      { campo: 'contacto', anterior: 'Ana', nuevo: null, cambio: 'quitado' },
      { campo: 'estado', anterior: 'ACTIVO', nuevo: 'ACTIVO', cambio: 'igual' },
      { campo: 'razonSocial', anterior: 'Kallpa', nuevo: 'Kallpa S.A.', cambio: 'modificado' },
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

  it('sin valores no hay filas', () => {
    expect(diferenciasDeEvento(null, null)).toEqual([]);
  });
});

describe('textoDeValor', () => {
  it('muestra textos tal cual, números y booleanos como texto, y objetos como JSON', () => {
    expect(textoDeValor('Kallpa')).toBe('Kallpa');
    expect(textoDeValor(12.5)).toBe('12.5');
    expect(textoDeValor(true)).toBe('Sí');
    expect(textoDeValor(false)).toBe('No');
    expect(textoDeValor(['a', 'b'])).toBe('["a","b"]');
    expect(textoDeValor(null)).toBe('(vacío)');
    expect(textoDeValor('')).toBe('(vacío)');
  });
});
