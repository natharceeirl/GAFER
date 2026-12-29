import { ConfiguracionSistema, esModoOperacionProduccion, validarConfiguracionParaEmisionOficial } from './configuracion-sistema';

describe('validarConfiguracionParaEmisionOficial', () => {
  it('identifica los tres valores de demostración de la migración inicial', () => {
    const config = new ConfiguracionSistema('global', ' ing. Carlos  Medina Ruiz ', '84512', null, '0023-2024-DESA/MINSA');

    expect(validarConfiguracionParaEmisionOficial(config)).toEqual([
      'Debe reemplazar el nombre del Director Técnico, que aún tiene el valor de demostración',
      'Debe reemplazar el CIP del Director Técnico, que aún tiene el valor de demostración',
      'Debe reemplazar la resolución sanitaria, que aún tiene el valor de demostración',
    ]);
  });

  it.each([{}, { directorNombre: '  ', directorCip: null, resolucionSanitaria: '' }])('identifica los campos vacíos o ausentes (%j)', (config) => {
    expect(validarConfiguracionParaEmisionOficial(config)).toEqual([
      'Debe configurar el nombre del Director Técnico',
      'Debe configurar el CIP del Director Técnico',
      'Debe configurar la resolución sanitaria',
    ]);
  });

  it('acepta una configuración con valores oficiales', () => {
    const config = new ConfiguracionSistema('global', 'Ing. Ana Torres Vega', '72431', null, '0045-2026-DESA/MINSA');

    expect(validarConfiguracionParaEmisionOficial(config)).toEqual([]);
    expect(validarConfiguracionParaEmisionOficial({ ...config, directorCip: '84512' })).toEqual([
      'Debe reemplazar el CIP del Director Técnico, que aún tiene el valor de demostración',
    ]);
  });
});

describe('esModoOperacionProduccion', () => {
  it('usa GAFER_MODO_OPERACION con independencia de NODE_ENV', () => {
    expect(esModoOperacionProduccion({ GAFER_MODO_OPERACION: ' Produccion ', NODE_ENV: 'development' })).toBe(true);
    expect(esModoOperacionProduccion({ GAFER_MODO_OPERACION: 'demo', NODE_ENV: 'production' })).toBe(false);
    expect(esModoOperacionProduccion({ NODE_ENV: 'production' })).toBe(false);
  });
});
