import { describe, expect, it } from 'vitest';
import { escalaMax, ticksDelEje } from './Graficos';

describe('ticksDelEje: líneas de la grilla legibles', () => {
  it('usa cuartos cuando caen en enteros', () => {
    expect(ticksDelEje(20)).toEqual([0, 5, 10, 15, 20]);
  });

  it('usa mitades cuando los cuartos tendrían decimales', () => {
    expect(ticksDelEje(10)).toEqual([0, 5, 10]);
  });

  it('con un máximo impar deja solo 0 y el máximo', () => {
    expect(ticksDelEje(5)).toEqual([0, 5]);
    expect(ticksDelEje(1)).toEqual([0, 1]);
  });

  it('solo usa cuartos con máximos que empiezan en 1 o 2 (ticks redondos)', () => {
    expect(ticksDelEje(2000)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(ticksDelEje(100)).toEqual([0, 25, 50, 75, 100]);
    expect(ticksDelEje(2500)).toEqual([0, 1250, 2500]);
    expect(ticksDelEje(50)).toEqual([0, 25, 50]);
  });

  it('acompaña a escalaMax con máximos redondos', () => {
    expect(ticksDelEje(escalaMax(17))).toEqual([0, 5, 10, 15, 20]);
  });
});
