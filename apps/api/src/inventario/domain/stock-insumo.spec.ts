import { estaBajoUmbral, faltanteDeStock } from './stock-insumo';

describe('estaBajoUmbral (GAF-79)', () => {
  it('alerta cuando la cantidad llega al umbral o baja de él', () => {
    expect(estaBajoUmbral(10, 10)).toBe(true);
    expect(estaBajoUmbral(9.5, 10)).toBe(true);
    expect(estaBajoUmbral(10.001, 10)).toBe(false);
  });

  it('un stock negativo con umbral también alerta', () => {
    expect(estaBajoUmbral(-3, 0)).toBe(true);
  });

  it('sin umbral definido no hay alerta', () => {
    expect(estaBajoUmbral(-3, null)).toBe(false);
  });
});

describe('faltanteDeStock', () => {
  it('un saldo negativo es la cantidad que falta registrar como entrada', () => {
    expect(faltanteDeStock(-180)).toBe(180);
    expect(faltanteDeStock(-0.0005)).toBe(0.001);
  });

  it('con saldo cero o positivo no falta nada', () => {
    expect(faltanteDeStock(0)).toBe(0);
    expect(faltanteDeStock(12)).toBe(0);
  });
});
