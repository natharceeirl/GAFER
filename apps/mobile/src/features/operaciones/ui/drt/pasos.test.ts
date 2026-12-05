import { describe, it, expect } from 'vitest';
import type { Faltante } from '../../model/acta-faltantes';
import { PASOS_ACTA, contarPorPaso, pasoDeFaltante, resumirPasos, siguienteFaltante } from './pasos';

const f = (campo: string, seccion: number | null): Faltante => ({ campo, seccion, etiqueta: campo, mensaje: 'Falta completar' });

describe('pasos del acta DRT', () => {
  it('mapea las secciones del modelo a los pasos sin renumerarlas', () => {
    expect(PASOS_ACTA.map((p) => p.seccion)).toEqual([1, 2, 3, 4, 5, 8, null, 6, 7]);
    expect(pasoDeFaltante(f('fecha', 1))).toBe(1);
    expect(pasoDeFaltante(f('estacion.3', 8))).toBe(6);
    expect(pasoDeFaltante(f('resultadosRecomendaciones', 6))).toBe(8);
    expect(pasoDeFaltante(f('firmas.firma', 7))).toBe(9);
    expect(pasoDeFaltante(f('fotos', null))).toBe(7);
    expect(pasoDeFaltante(f('otro', null))).toBeNull();
  });

  it('cuenta pendientes por paso y busca el siguiente dando la vuelta', () => {
    const faltantes = [f('estacion.1', 8), f('estacion.2', 8), f('firmas.firma', 7), f('fecha', 1)];
    expect(contarPorPaso(faltantes)).toEqual({ 6: 2, 9: 1, 1: 1 });
    expect(siguienteFaltante(faltantes)?.paso).toBe(1);
    expect(siguienteFaltante(faltantes, 2)?.paso).toBe(6);
    expect(siguienteFaltante(faltantes, 7)?.paso).toBe(9);
    expect(siguienteFaltante([], 1)).toBeNull();
  });

  it('resume el estado: sin revisar hasta abrirlo, y todo revisado tras intentar finalizar', () => {
    const faltantes = [f('estacion.1', 8)];
    const antes = resumirPasos(faltantes, { 1: true }, false);
    expect(antes[0].texto).toBe('Completo');
    expect(antes[5].texto).toBe('Sin revisar');
    const despues = resumirPasos(faltantes, { 1: true }, true);
    expect(despues[5].texto).toBe('Falta 1 dato');
    expect(despues[2].texto).toBe('Completo');
  });
});
