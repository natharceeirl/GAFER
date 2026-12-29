import { describe, expect, it } from 'vitest';
import {
  DniSchema,
  FechaSchema,
  HoraSchema,
  LARGO_MAXIMO_TELEFONO,
  limpiarTelefono,
  MONTO_MAXIMO,
  MontoSchema,
  PaginacionQuerySchema,
  RucSchema,
  esRucValido,
  TelefonoSchema,
  tieneComoMuchoDosDecimales,
} from './comun';

describe('RucSchema', () => {
  it.each(['20991070011', '20601234565', '10456789124', '20100070970'])('acepta el RUC válido %j', (v) =>
    expect(RucSchema.safeParse(v).success).toBe(true),
  );
  it.each(['2050856543', '205085654345', '2050856543A', ' 20991070011', ''])('rechaza el formato %j', (v) =>
    expect(RucSchema.safeParse(v).success).toBe(false),
  );
  it('rechaza un dígito verificador incorrecto con un mensaje claro', () => {
    const resultado = RucSchema.safeParse('20601234560');
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.message).toMatch(/dígito verificador/);
  });
  it('rechaza un prefijo distinto de 10 o 20', () => {
    const resultado = RucSchema.safeParse('30601234565');
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0]?.message).toMatch(/empieza con 10 .* o 20/);
  });
});

describe('esRucValido', () => {
  it('calcula el dígito verificador con módulo 11', () => {
    expect(esRucValido('20991070011')).toBe(true);
    expect(esRucValido('20991070012')).toBe(false);
  });
});

describe('DniSchema', () => {
  it('acepta 8 dígitos', () => expect(DniSchema.safeParse('45678912').success).toBe(true));
  it.each(['4567891', '456789123', 'abcdefgh'])('rechaza %j', (v) => expect(DniSchema.safeParse(v).success).toBe(false));
});

describe('FechaSchema', () => {
  it('acepta AAAA-MM-DD reales, incluido 29 de febrero bisiesto', () => {
    expect(FechaSchema.safeParse('2026-09-28').success).toBe(true);
    expect(FechaSchema.safeParse('2028-02-29').success).toBe(true);
  });
  it.each(['2026-02-30', '2027-02-29', '2026-13-01', '28/09/2026', '2026-9-8', '2026-09-28T10:00:00Z'])(
    'rechaza %j',
    (v) => expect(FechaSchema.safeParse(v).success).toBe(false),
  );
});

describe('HoraSchema', () => {
  it.each(['00:00', '08:30', '23:59'])('acepta %j', (v) => expect(HoraSchema.safeParse(v).success).toBe(true));
  it.each(['24:00', '12:60', '8:30', '08:30:00', ''])('rechaza %j', (v) => expect(HoraSchema.safeParse(v).success).toBe(false));
});

describe('TelefonoSchema (Perú: 9 dígitos)', () => {
  const MENSAJE = 'Ingrese un teléfono de 9 dígitos: celular (9xx xxx xxx) o fijo con código de ciudad (01 xxx xxxx, 054 xxx xxx).';

  it.each([
    '958123456',
    '987 654 321',
    '987-654-321',
    '01 234 5678',
    '(01) 234-5678',
    '054 123 456',
    '(054) 123-456',
    '+51 987 654 321',
    '+51987654321',
    '+51 (054) 123-456',
    '51987654321',
    '51 987 654 321',
  ])('acepta %s', (valor) => {
    expect(TelefonoSchema.safeParse(valor).success).toBe(true);
  });

  it.each([
    ['8 dígitos', '95812345'],
    ['10 dígitos', '9581234567'],
    ['20 dígitos', '95812345678901234567'],
    ['empieza con otro dígito', '558123456'],
    ['fijo sin cero inicial', '54123456'],
    ['+51 con 8 dígitos', '+51 95812345'],
    ['+51 con 10 dígitos', '+51 9581234567'],
    ['51 sin el resto de dígitos', '5195812345'],
    ['+ fuera del inicio', '98765+4321'],
    ['código de ciudad inexistente', '000000000'],
    ['código de ciudad que no se usa', '091 234 567'],
    ['letras', '95812345a'],
    ['vacío', '   '],
  ])('rechaza %s', (_caso, valor) => {
    const resultado = TelefonoSchema.safeParse(valor);
    expect(resultado.success).toBe(false);
  });

  it('explica la regla en el mensaje de error', () => {
    const resultado = TelefonoSchema.safeParse('95812345678901234567');
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0].message).toBe(MENSAJE);
  });

  it('la forma válida más larga cabe en el largo máximo de los formularios', () => {
    expect('+51 (054) 123-456'.length).toBeLessThanOrEqual(LARGO_MAXIMO_TELEFONO);
  });

  it('al escribir descarta letras y signos ajenos, y conserva entero un número con +51', () => {
    expect(limpiarTelefono('+51 959 123 456')).toBe('+51 959 123 456');
    expect(limpiarTelefono('cel. 959-123-456 (Ana)')).toBe(' 959-123-456 ()');
    expect(limpiarTelefono('95812345678901234567')).toHaveLength(LARGO_MAXIMO_TELEFONO);
  });

  it('guarda el teléfono tal como se escribió, sin normalizarlo', () => {
    expect(TelefonoSchema.parse('+51 (054) 123-456')).toBe('+51 (054) 123-456');
  });
});

describe('PaginacionQuerySchema', () => {
  it('aplica 20 registros desde el inicio cuando la consulta no indica nada', () => {
    expect(PaginacionQuerySchema.parse({})).toEqual({ limit: 20, offset: 0 });
  });
  it('convierte los números que llegan como texto en la URL', () => {
    expect(PaginacionQuerySchema.parse({ limit: '50', offset: '100', busqueda: 'KAPPA' })).toEqual({
      limit: 50,
      offset: 100,
      busqueda: 'KAPPA',
    });
  });
  it.each([{ limit: '0' }, { limit: '101' }, { limit: '1.5' }, { limit: 'abc' }, { offset: '-1' }])('rechaza %j', (consulta) =>
    expect(PaginacionQuerySchema.safeParse(consulta).success).toBe(false),
  );
});

describe('MontoSchema: máximo 2 decimales (NUMERIC(12, 2))', () => {
  it.each([0, 1, 10.5, 10.99, 0.01, 1200.5, 25000.5, 0.3, 1.1, 100.07, MONTO_MAXIMO])('acepta %s', (monto) =>
    expect(MontoSchema.safeParse(monto).success).toBe(true),
  );

  it.each([10.999, 0.001, 1.005, 0.1 + 0.2, 1e-7, 1_234_567.891])('rechaza %s por tener más de 2 decimales', (monto) => {
    const resultado = MontoSchema.safeParse(monto);
    expect(resultado.success).toBe(false);
    if (!resultado.success) expect(resultado.error.issues[0].message).toBe('El monto admite como máximo 2 decimales');
  });
});

describe('tieneComoMuchoDosDecimales', () => {
  it('distingue valores con 2 decimales de los que tienen más, sin errores de coma flotante', () => {
    expect(tieneComoMuchoDosDecimales(1.15)).toBe(true);
    expect(tieneComoMuchoDosDecimales(4.35)).toBe(true);
    expect(tieneComoMuchoDosDecimales(8.2)).toBe(true);
    expect(tieneComoMuchoDosDecimales(10.999)).toBe(false);
    expect(tieneComoMuchoDosDecimales(Number.NaN)).toBe(false);
    expect(tieneComoMuchoDosDecimales(Number.POSITIVE_INFINITY)).toBe(false);
  });
});
