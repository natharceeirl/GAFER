import { describe, expect, it } from 'vitest';
import { numero, porcentaje, tonoCumplimiento } from './formato';

describe('numero: cifras del panel en es-PE', () => {
  it('separa los miles y deja a lo más un decimal', () => {
    expect(numero(12000)).toBe('12,000');
    expect(numero(1234.56)).toBe('1,234.6');
    expect(numero(7)).toBe('7');
  });
});

describe('porcentaje: sin decimales y con el signo separado', () => {
  it('redondea al entero', () => {
    expect(porcentaje(89.6)).toBe('90 %');
    expect(porcentaje(0)).toBe('0 %');
  });

  it('calcula la fracción cuando recibe parte y total', () => {
    expect(porcentaje(53, 59)).toBe('90 %');
    expect(porcentaje(1, 3)).toBe('33 %');
  });

  it('con total cero no divide: 0 %', () => {
    expect(porcentaje(0, 0)).toBe('0 %');
  });
});

describe('tonoCumplimiento: semáforo del cumplimiento', () => {
  it('verde desde 90 %, amarillo desde 60 % y rojo por debajo', () => {
    expect(tonoCumplimiento(100)).toBe('verde');
    expect(tonoCumplimiento(90)).toBe('verde');
    expect(tonoCumplimiento(89)).toBe('amarillo');
    expect(tonoCumplimiento(60)).toBe('amarillo');
    expect(tonoCumplimiento(59)).toBe('rojo');
    expect(tonoCumplimiento(0)).toBe('rojo');
  });
});
