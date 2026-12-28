import { seleccionDeFila } from './kysely-seleccion-pdf';

const INSUMO = '6f1d7a52-3a4b-4c1d-9e2f-0a1b2c3d4e5f';

describe('seleccionDeFila: licencia sanitaria en su propia columna (041)', () => {
  it('sin fila incluye la licencia', () => {
    expect(seleccionDeFila(undefined).incluirLicenciaSanitaria).toBe(true);
  });

  it.each([true, false])('lee la columna incluir_licencia_sanitaria (%s)', (incluir) => {
    const seleccion = seleccionDeFila({ anexos_excluidos: { [INSUMO]: ['HOJA_MSDS'] }, fotos: null, incluir_licencia_sanitaria: incluir });
    expect(seleccion).toEqual({ incluirLicenciaSanitaria: incluir, anexosExcluidos: { [INSUMO]: ['HOJA_MSDS'] }, fotos: null });
  });

  it('sigue leyendo la clave antigua del JSONB y no la confunde con un insumo', () => {
    const antigua = { anexos_excluidos: { incluirLicenciaSanitaria: false, [INSUMO]: ['FICHA_TECNICA'] }, fotos: null };
    expect(seleccionDeFila({ ...antigua, incluir_licencia_sanitaria: true })).toEqual({
      incluirLicenciaSanitaria: false, anexosExcluidos: { [INSUMO]: ['FICHA_TECNICA'] }, fotos: null,
    });
    expect(seleccionDeFila(antigua).incluirLicenciaSanitaria).toBe(false);
  });
});
