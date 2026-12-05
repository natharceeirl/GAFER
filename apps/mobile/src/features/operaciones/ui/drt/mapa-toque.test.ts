import { describe, it, expect } from 'vitest';
import { esToqueParaCrear, MAX_DISTANCIA_TOQUE_DP, MAX_DURACION_TOQUE_MS, type ResumenGesto } from './mapa-toque';

const toque: ResumenGesto = { maxToques: 1, distanciaMax: 2, duracionMs: 90, hizoOtroGesto: false };

describe('esToqueParaCrear', () => {
  it('acepta un toque breve, con un dedo y casi sin movimiento', () => {
    expect(esToqueParaCrear(toque)).toBe(true);
    expect(esToqueParaCrear({ ...toque, distanciaMax: MAX_DISTANCIA_TOQUE_DP - 0.1, duracionMs: MAX_DURACION_TOQUE_MS - 1 })).toBe(true);
  });

  it('rechaza el movimiento de 10 dp o más, aunque el dedo vuelva al punto de partida', () => {
    expect(esToqueParaCrear({ ...toque, distanciaMax: MAX_DISTANCIA_TOQUE_DP })).toBe(false);
    expect(esToqueParaCrear({ ...toque, distanciaMax: 40 })).toBe(false);
  });

  it('rechaza el toque que dura 250 ms o más', () => {
    expect(esToqueParaCrear({ ...toque, duracionMs: MAX_DURACION_TOQUE_MS })).toBe(false);
    expect(esToqueParaCrear({ ...toque, duracionMs: 900 })).toBe(false);
  });

  it('rechaza un segundo dedo aunque sea momentáneo y el soltar el último dedo de un pellizco', () => {
    expect(esToqueParaCrear({ ...toque, maxToques: 2 })).toBe(false);
    expect(esToqueParaCrear({ ...toque, maxToques: 3, hizoOtroGesto: true })).toBe(false);
  });

  it('rechaza un gesto que fue pan, pellizco, arrastre o pulsación larga', () => {
    expect(esToqueParaCrear({ ...toque, hizoOtroGesto: true })).toBe(false);
  });

  it('rechaza un gesto sin dedos registrados', () => {
    expect(esToqueParaCrear({ ...toque, maxToques: 0 })).toBe(false);
  });
});
