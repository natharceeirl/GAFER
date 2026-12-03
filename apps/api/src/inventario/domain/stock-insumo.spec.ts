import { estaBajoUmbral } from './stock-insumo';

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
