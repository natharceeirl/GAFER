import { describe, expect, it } from 'vitest';
import { FUENTE_NEGRITA, FUENTE_NORMAL, fuente } from './tipografia';

describe('fuente (Atkinson Hyperlegible)', () => {
  it('usa regular por defecto y para pesos menores a 600', () => {
    expect(fuente()).toEqual({ fontFamily: FUENTE_NORMAL });
    expect(fuente('normal')).toEqual({ fontFamily: FUENTE_NORMAL });
    expect(fuente('400')).toEqual({ fontFamily: 'AtkinsonHyperlegible_400Regular' });
    expect(fuente('500')).toEqual({ fontFamily: FUENTE_NORMAL });
  });

  it('usa negrita desde 600 y para "bold"', () => {
    for (const peso of ['600', '700', '800', '900', 'bold'] as const) {
      expect(fuente(peso)).toEqual({ fontFamily: 'AtkinsonHyperlegible_700Bold' });
    }
    expect(FUENTE_NEGRITA).toBe('AtkinsonHyperlegible_700Bold');
  });

  it('no devuelve fontWeight (en Android una familia propia no debe llevarlo)', () => {
    expect(Object.keys(fuente('800'))).toEqual(['fontFamily']);
  });
});
