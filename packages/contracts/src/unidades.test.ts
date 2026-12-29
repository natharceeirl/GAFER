import { describe, expect, it } from 'vitest';
import { cantidadConUnidad, nombreUnidadMedida } from './unidades';

describe('unidades de medida en pantalla', () => {
  it.each([
    [1, 'SOBRE', '1 sobre'], [28, 'SOBRE', '28 sobres'], [0, 'SOBRE', '0 sobres'], [-1, 'SOBRE', '-1 sobre'], [-12, 'SOBRE', '-12 sobres'],
    [1, 'BLOQUE', '1 bloque'], [400, 'BLOQUE', '400 bloques'], [0.5, 'BLOQUE', '0.5 bloques'],
    [1, 'UNIDAD', '1 unidad'], [2, 'UNIDAD', '2 unidades'],
    [1, 'L', '1 L'], [12, 'L', '12 L'], [250, 'ML', '250 ml'], [30, 'G', '30 g'], [2.12345, 'KG', '2.123 kg'],
  ])('%d %s se lee «%s»', (cantidad, unidad, texto) => expect(cantidadConUnidad(cantidad, unidad)).toBe(texto));

  it('respeta la unidad escrita en campo que no reconoce y admite que falte', () => {
    expect(cantidadConUnidad(3, 'galón')).toBe('3 galón');
    expect(cantidadConUnidad(2, 'sobre')).toBe('2 sobres');
    expect(cantidadConUnidad(3, null)).toBe('3');
  });

  it('sin cantidad da el plural', () => expect(nombreUnidadMedida('BLOQUE')).toBe('bloques'));
});
