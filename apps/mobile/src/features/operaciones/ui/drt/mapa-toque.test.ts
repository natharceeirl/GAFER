import { describe, it, expect } from 'vitest';
import { esGestoContaminado, esToqueParaCrear, GRACIA_MULTITACTIL_MS, MAX_DISTANCIA_TOQUE_DP, MAX_DURACION_TOQUE_MS, type ResumenGesto } from './mapa-toque';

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

  it('rechaza todo release dentro de un ciclo que tuvo dos o más dedos, aunque el último gesto sea de un dedo', () => {
    expect(esToqueParaCrear({ ...toque, huboMultitactil: true })).toBe(false);
  });

  it('rechaza un toque nuevo a menos de 350 ms del fin de un gesto multitáctil y lo acepta después', () => {
    expect(esToqueParaCrear({ ...toque, huboMultitactil: false, msDesdeFinMultitactil: GRACIA_MULTITACTIL_MS - 1 })).toBe(false);
    expect(esToqueParaCrear({ ...toque, huboMultitactil: false, msDesdeFinMultitactil: GRACIA_MULTITACTIL_MS })).toBe(true);
    expect(esToqueParaCrear({ ...toque, msDesdeFinMultitactil: Number.POSITIVE_INFINITY })).toBe(true);
  });
});

describe('esGestoContaminado', () => {
  it('es true dentro del ciclo multitáctil y durante la gracia, false fuera', () => {
    expect(esGestoContaminado({ huboMultitactil: true })).toBe(true);
    expect(esGestoContaminado({ msDesdeFinMultitactil: GRACIA_MULTITACTIL_MS - 1 })).toBe(true);
    expect(esGestoContaminado({ msDesdeFinMultitactil: GRACIA_MULTITACTIL_MS })).toBe(false);
    expect(esGestoContaminado({})).toBe(false);
  });
});
