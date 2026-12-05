import { opcionesCors, servidoresOpenApi } from './configuracion-http';

describe('opcionesCors: orígenes permitidos según CORS_ORIGINS', () => {
  it('sin CORS_ORIGINS (o vacío) mantiene el CORS abierto del entorno de desarrollo', () => {
    expect(opcionesCors(undefined)).toEqual({});
    expect(opcionesCors('')).toEqual({});
    expect(opcionesCors('  ,  ')).toEqual({});
  });

  it('con una lista separada por comas permite solo esos orígenes, sin espacios ni barra final', () => {
    expect(opcionesCors('https://gafer.example.com, https://admin.gafer.example.com/')).toEqual({
      origin: ['https://gafer.example.com', 'https://admin.gafer.example.com'],
    });
  });

  it('"*" permite cualquier origen de forma explícita', () => {
    expect(opcionesCors('*')).toEqual({ origin: '*' });
  });

  it('rechaza al arrancar un origen que no es una URL http(s) sin ruta (evita listas mal escritas)', () => {
    expect(() => opcionesCors('gafer.example.com')).toThrow(
      'CORS_ORIGINS debe ser "*" o una lista de orígenes http(s) separados por comas; valor inválido: "gafer.example.com"',
    );
    expect(() => opcionesCors('https://gafer.example.com/api')).toThrow('valor inválido: "https://gafer.example.com/api"');
  });
});

describe('servidoresOpenApi: servidor de la documentación sin URL fija', () => {
  it('sin OPENAPI_SERVER_URL usa el mismo origen que sirve la documentación', () => {
    expect(servidoresOpenApi(undefined)).toEqual([{ url: '/', descripcion: 'Mismo origen que la documentación' }]);
    expect(servidoresOpenApi(' ')).toEqual([{ url: '/', descripcion: 'Mismo origen que la documentación' }]);
  });

  it('con OPENAPI_SERVER_URL usa ese servidor, sin barra final', () => {
    expect(servidoresOpenApi('https://gafer.example.com/')).toEqual([
      { url: 'https://gafer.example.com', descripcion: 'Servidor configurado (OPENAPI_SERVER_URL)' },
    ]);
  });
});
