import { describe, expect, it } from 'vitest';
import { ESCALA_PLANO, aEspacioPlano, aPixeles, radioEnPixeles } from './espacio-plano';

describe('espacio del plano sin foto (0..1000, el mismo que usa la app)', () => {
  const lienzo = { ancho: 800, alto: 400 };

  it('un clic en el lienzo se guarda en el espacio 0..1000 de cada eje, sin depender del tamaño de la pantalla', () => {
    expect(aEspacioPlano({ x: 400, y: 100 }, lienzo)).toEqual({ x: 500, y: 250 });
    expect(aEspacioPlano({ x: 400, y: 100 }, { ancho: 1600, alto: 800 })).toEqual({ x: 250, y: 125 });
  });

  it('nunca sale del espacio: un punto fuera del lienzo queda en el borde', () => {
    expect(aEspacioPlano({ x: -5, y: 900 }, lienzo)).toEqual({ x: 0, y: ESCALA_PLANO });
  });

  it('lo guardado se dibuja en la proporción del lienzo (ida y vuelta)', () => {
    expect(aPixeles({ x: 500, y: 250 }, lienzo)).toEqual({ x: 400, y: 100 });
    const p = { x: 123, y: 456 };
    const ida = aPixeles(p, lienzo);
    expect(aEspacioPlano(ida, lienzo)).toEqual(p);
  });

  it('una estación que la app ubicó (posición 0..1 × 1000) cae donde el técnico la marcó', () => {
    const desdeApp = { x: Math.round(0.25 * 1000), y: Math.round(0.75 * 1000) };
    expect(aPixeles(desdeApp, lienzo)).toEqual({ x: 200, y: 300 });
  });

  it('el radio del aura escala con el lado menor del lienzo', () => {
    expect(radioEnPixeles(100, lienzo)).toBe(40);
    expect(radioEnPixeles(100, { ancho: 0, alto: 0 })).toBe(0);
  });
});
