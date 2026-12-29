import { describe, expect, it } from 'vitest';
import { esperaAutoguardado } from './autoguardado';

describe('autoguardado del borrador', () => {
  it('espera la pausa, pero nunca más de 5 s desde el primer cambio sin guardar', () => {
    expect(esperaAutoguardado(0, 0)).toBe(1500);
    expect(esperaAutoguardado(4000, 0)).toBe(1000);
    expect(esperaAutoguardado(6000, 0)).toBe(0);
  });

  it('escribiendo una tecla cada segundo se guarda a los 5 s', () => {
    let guardadoEn: number | null = null;
    for (let t = 0; t < 20_000 && guardadoEn === null; t += 1000) {
      const vence = t + esperaAutoguardado(t, 0);
      if (vence <= t + 1000) guardadoEn = vence;
    }
    expect(guardadoEn).toBe(5000);
  });
});
