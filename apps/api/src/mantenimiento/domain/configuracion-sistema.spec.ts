import { ConfiguracionSistema, exigirModoOperacion, esModoOperacionProduccion, validarConfiguracionParaEmisionOficial } from './configuracion-sistema';

const EMPRESA = { empresa: { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456786' } };
const DONDE = 'Un Administrador puede hacerlo en «Mantenimiento → Empresa y firma»';

describe('validarConfiguracionParaEmisionOficial', () => {
  it('identifica los tres valores de demostración de la migración inicial', () => {
    const config = new ConfiguracionSistema('global', ' ing. Carlos  Medina Ruiz ', '84512', null, '0023-2024-DESA/MINSA', EMPRESA);

    expect(validarConfiguracionParaEmisionOficial(config)).toEqual([
      'Debe reemplazar el nombre del Director Técnico, que aún tiene el valor de demostración',
      'Debe reemplazar el CIP del Director Técnico, que aún tiene el valor de demostración',
      'Debe reemplazar la resolución sanitaria, que aún tiene el valor de demostración',
      DONDE,
    ]);
  });

  it.each([{}, { directorNombre: '  ', directorCip: null, resolucionSanitaria: '' }])('identifica los campos vacíos o ausentes (%j)', (config) => {
    expect(validarConfiguracionParaEmisionOficial(config)).toEqual([
      'Debe configurar la razón social de la empresa',
      'Debe configurar el RUC de la empresa',
      'Debe configurar el nombre del Director Técnico',
      'Debe configurar el CIP del Director Técnico',
      'Debe configurar la resolución sanitaria',
      DONDE,
    ]);
  });

  it('acepta una configuración con valores oficiales', () => {
    const config = new ConfiguracionSistema('global', 'Ing. Ana Torres Vega', '72431', null, '0045-2026-DESA/MINSA', EMPRESA);

    expect(validarConfiguracionParaEmisionOficial(config)).toEqual([]);
    expect(validarConfiguracionParaEmisionOficial({ ...config, directorCip: '84512' })).toEqual([
      'Debe reemplazar el CIP del Director Técnico, que aún tiene el valor de demostración',
      DONDE,
    ]);
  });

  it.each([
    ['Ing. Carlos Medina Ruiz', '72431'],
    ['Ing. Director Demo', '72431'],
    [' ING. DIRECTOR  DEMO ', '72431'],
    ['Ing. Ricardo Salazar Paredes', '72431'],
    ['Ing. Ana Torres Vega', '98214'],
  ])('rechaza los datos que dejan las migraciones y las cargas de ejemplo (%s, CIP %s)', (nombre, cip) => {
    const errores = validarConfiguracionParaEmisionOficial(new ConfiguracionSistema('global', nombre, cip, null, '0045-2026-DESA/MINSA', EMPRESA));
    expect(errores).toEqual([expect.stringContaining('valor de demostración'), DONDE]);
  });

  it.each([
    [{}, ['Debe configurar la razón social de la empresa', 'Debe configurar el RUC de la empresa']],
    [{ empresa: null }, ['Debe configurar la razón social de la empresa', 'Debe configurar el RUC de la empresa']],
    [{ empresa: { razonSocial: '  ', ruc: '20123456786' } }, ['Debe configurar la razón social de la empresa']],
    [{ empresa: { razonSocial: 'Saneamiento Andino S.A.C.' } }, ['Debe configurar el RUC de la empresa']],
    [{ empresa: { razonSocial: 'Saneamiento Andino S.A.C.', ruc: '20123456789' } }, ['Debe corregir el RUC de la empresa, que no es válido']],
  ])('exige la razón social y un RUC válido (%j)', (parametros, esperados) => {
    const config = new ConfiguracionSistema('global', 'Ing. Ana Torres Vega', '72431', null, '0045-2026-DESA/MINSA', parametros as Record<string, unknown>);
    expect(validarConfiguracionParaEmisionOficial(config)).toEqual([...esperados, DONDE]);
  });
});

describe('esModoOperacionProduccion', () => {
  it('usa GAFER_MODO_OPERACION con independencia de NODE_ENV', () => {
    expect(esModoOperacionProduccion({ GAFER_MODO_OPERACION: ' Produccion ', NODE_ENV: 'development' })).toBe(true);
    expect(esModoOperacionProduccion({ GAFER_MODO_OPERACION: 'demo', NODE_ENV: 'production' })).toBe(false);
    expect(esModoOperacionProduccion({ NODE_ENV: 'production' })).toBe(false);
  });
});

describe('exigirModoOperacion', () => {
  it.each(['produccion', 'demo', ' Produccion '])('en producción acepta «%s»', (modo) => {
    expect(() => exigirModoOperacion({ NODE_ENV: 'production', GAFER_MODO_OPERACION: modo })).not.toThrow();
  });

  it.each([undefined, '', '  '])('en producción no arranca sin la variable (%j)', (modo) => {
    expect(() => exigirModoOperacion({ NODE_ENV: 'production', GAFER_MODO_OPERACION: modo })).toThrow(/Falta la variable de entorno GAFER_MODO_OPERACION/);
  });

  it.each(['producción', 'production', 'prueba'])('en producción no arranca con otro valor (%s)', (modo) => {
    expect(() => exigirModoOperacion({ NODE_ENV: 'production', GAFER_MODO_OPERACION: modo })).toThrow(/no válido.*"produccion".*"demo"/);
  });

  it.each([undefined, 'development', 'test'])('fuera de producción es opcional (NODE_ENV=%s)', (NODE_ENV) => {
    expect(() => exigirModoOperacion({ NODE_ENV })).not.toThrow();
  });
});
