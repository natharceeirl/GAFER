import { describe, expect, it } from 'vitest';
import type { Estacion } from '@gafer/contracts';
import { hayTrampaSinEspecificar, marcadorDe, verticesTriangulo } from './marcador';

const estacion = (parcial: Partial<Estacion> = {}): Estacion => ({
  id: 'e1111111-1111-4111-8111-111111111111',
  numero: 1,
  tipoEstacion: 'CEBO_RATICIDA',
  colorIcono: 'VERDE',
  colorAura: 'SIN_COLOR',
  ...parcial,
});

describe('marcadorDe (GAF-102)', () => {
  it('toma el tipo y el estado de la estación con los colores y textos de la leyenda de GAFER', () => {
    const m = marcadorDe(estacion({ tipoDispositivo: 'TRAMPA_GOMA', tipoEstacion: 'TRAMPA_MECANICA', estadoVisita: 'CAMBIO_CEBO' }));
    expect(m).toEqual({
      tipo: 'TRAMPA_GOMA',
      estado: 'CAMBIO_CEBO',
      colorTipo: '#f2c200',
      colorEstado: '#4fc3f7',
      textoTipo: 'Trampa de goma',
      textoEstado: 'Cambio de cebo por mal estado',
    });
  });

  it('una estación sin tipo ni estado (datos anteriores) los toma de su forma y su ícono', () => {
    const m = marcadorDe(estacion({ tipoEstacion: 'TRAMPA_MECANICA', colorIcono: 'ROJO' }));
    expect(m).toMatchObject({ tipo: 'TRAMPA_SIN_ESPECIFICAR', estado: 'CON_ACTIVIDAD', textoTipo: 'Trampa sin especificar' });
  });
});

describe('verticesTriangulo', () => {
  it('es equilátero, con la punta hacia arriba y centrado en el punto', () => {
    const [arriba, derecha, izquierda] = verticesTriangulo({ x: 100, y: 100 }, 10);
    expect(arriba).toEqual({ x: 100, y: 90 });
    expect(derecha.y).toBeCloseTo(105);
    expect(izquierda.y).toBeCloseTo(105);
    expect(derecha.x - 100).toBeCloseTo(100 - izquierda.x);
    const lado = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    expect(lado(arriba, derecha)).toBeCloseTo(lado(derecha, izquierda));
    expect(lado(arriba, izquierda)).toBeCloseTo(lado(derecha, izquierda));
  });
});

describe('hayTrampaSinEspecificar', () => {
  it('solo si alguna estación es una trampa sin especificar', () => {
    expect(hayTrampaSinEspecificar([estacion(), estacion({ tipoDispositivo: 'TRAMPA_GOLPE', tipoEstacion: 'TRAMPA_MECANICA' })])).toBe(false);
    expect(hayTrampaSinEspecificar([estacion({ tipoEstacion: 'TRAMPA_MECANICA' })])).toBe(true);
  });
});
