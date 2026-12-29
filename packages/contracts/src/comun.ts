import { z } from 'zod';

const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

/** Dígito verificador del RUC (SUNAT, módulo 11) sobre los 10 primeros dígitos. */
function digitoVerificadorRuc(primerosDiez: string): number {
  const suma = PESOS_RUC.reduce((total, peso, i) => total + peso * Number(primerosDiez[i]), 0);
  const resto = 11 - (suma % 11);
  return resto === 10 ? 0 : resto === 11 ? 1 : resto;
}

/** true si el RUC tiene 11 dígitos, empieza con 10 (persona natural) o 20 (persona jurídica) y su dígito verificador cuadra. */
export function esRucValido(ruc: string): boolean {
  return /^(10|20)\d{9}$/.test(ruc) && digitoVerificadorRuc(ruc.slice(0, 10)) === Number(ruc[10]);
}

/** RUC peruano: 11 dígitos, prefijo 10 o 20 y dígito verificador módulo 11 (Spec §7.1). */
export const RucSchema = z
  .string()
  .regex(/^\d{11}$/, 'El RUC tiene 11 dígitos, sin letras ni espacios')
  .refine((ruc) => !/^\d{11}$/.test(ruc) || /^(10|20)/.test(ruc), 'El RUC empieza con 10 (persona natural) o 20 (empresa)')
  .refine(
    (ruc) => !/^(10|20)\d{9}$/.test(ruc) || esRucValido(ruc),
    'El RUC no es válido: revise los dígitos (el dígito verificador no corresponde)',
  );

/** DNI peruano: exactamente 8 dígitos (Spec §7.6). */
export const DniSchema = z.string().regex(/^\d{8}$/, 'El DNI tiene 8 dígitos, sin letras ni espacios');

/** Fecha calendario AAAA-MM-DD; rechaza días inexistentes como 2027-02-29. */
export const FechaSchema = z.string().refine((valor) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(valor);
}, 'La fecha debe tener el formato AAAA-MM-DD y existir en el calendario');

/** Hora HH:mm en formato de 24 horas. */
/** Largo máximo de los campos libres de observaciones del mantenimiento (servicio contratado, equipo). */
export const LARGO_MAXIMO_OBSERVACIONES = 1000;

/** Observaciones opcionales: se recortan; vacío o nulo significa "sin observaciones". */
export const ObservacionesSchema = z
  .string()
  .trim()
  .max(LARGO_MAXIMO_OBSERVACIONES, `Admite hasta ${LARGO_MAXIMO_OBSERVACIONES} caracteres`);

export const HoraSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'La hora debe tener el formato HH:mm');

/** Largo máximo del campo de teléfono en los formularios: cabe la forma más larga válida, "+51 (054) 123-456". */
export const LARGO_MAXIMO_TELEFONO = 18;

export const MENSAJE_TELEFONO_PERU =
  'Ingrese un teléfono de 9 dígitos: celular (9xx xxx xxx) o fijo con código de ciudad (01 xxx xxxx, 054 xxx xxx).';

/** Lo que se puede escribir en un teléfono: descarta letras y otros signos y corta en el largo máximo. */
export function limpiarTelefono(texto: string): string {
  return texto.replace(/[^0-9 +()-]/g, '').slice(0, LARGO_MAXIMO_TELEFONO);
}

/**
 * Número nacional de 9 dígitos de un teléfono peruano, o `null` si no lo es. Ignora espacios, guiones y paréntesis
 * y acepta el prefijo de país `+51` (o `51` cuando le siguen exactamente 9 dígitos). El número empieza con 9
 * (celular) o con un código de ciudad (fijo: Lima 01 + 7 dígitos; provincias 04x a 08x + 6 dígitos, p. ej. 054).
 */
export function numeroTelefonoPeru(valor: string): string | null {
  const compacto = valor.replace(/[\s()-]/g, '');
  let nacional: string;
  if (compacto.startsWith('+')) {
    if (!compacto.startsWith('+51')) return null;
    nacional = compacto.slice(3);
  } else if (/^51\d{9}$/.test(compacto)) {
    nacional = compacto.slice(2);
  } else {
    nacional = compacto;
  }
  return /^(9\d{8}|0[14-8]\d{7})$/.test(nacional) ? nacional : null;
}

/** Teléfono peruano (celular o fijo, 9 dígitos); se guarda tal como se escribió, sin normalizarlo. */
export const TelefonoSchema = z
  .string()
  .regex(/^[0-9 +()-]+$/, 'El teléfono solo admite dígitos, espacios y + ( ) -')
  .refine((valor) => numeroTelefonoPeru(valor) !== null, MENSAJE_TELEFONO_PERU);

/** Monedas permitidas para montos y presupuestos (PEN: Soles, USD: Dólares - GAF-105). */
export const MONEDAS_VALIDAS = ['PEN', 'USD'] as const;

/** Moneda para cotizaciones, montos y presupuestos (PEN: Soles, USD: Dólares - GAF-105). */
export const MonedaSchema = z.enum(MONEDAS_VALIDAS);
export type Moneda = z.infer<typeof MonedaSchema>;

/** Tope numérico compatible con columnas NUMERIC(12, 2) en PostgreSQL (< 10^10). */
export const MONTO_MAXIMO = 9_999_999_999.99;

/**
 * Indica si un número tiene como máximo 2 decimales, como exige NUMERIC(12, 2).
 * Compara el valor con su redondeo a 2 decimales (`toFixed`) en lugar de multiplicar por 100,
 * porque `x * 100` arrastra error de coma flotante (p. ej. 1.15 * 100 = 114.99999999999999).
 */
export function tieneComoMuchoDosDecimales(valor: number): boolean {
  return Number.isFinite(valor) && Number(valor.toFixed(2)) === valor;
}

/** Monto monetario no negativo, con hasta 2 decimales y acotado a NUMERIC(12, 2). */
export const MontoSchema = z
  .number()
  .nonnegative('El monto no puede ser negativo')
  .max(MONTO_MAXIMO, `El monto no puede superar ${MONTO_MAXIMO}`)
  .refine(
    // Los valores no finitos ya los rechazan las otras reglas; así no se duplica la incidencia.
    (valor) => !Number.isFinite(valor) || tieneComoMuchoDosDecimales(valor),
    'El monto admite como máximo 2 decimales',
  );

/** Consulta paginada de los listados: 20 registros por defecto, hasta 100; los números llegan como texto en la URL. */
export const PaginacionQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20).describe('Número de registros a retornar (1 a 100)'),
  offset: z.coerce.number().int().min(0).default(0).describe('Desplazamiento / offset'),
  busqueda: z.string().optional().describe('Búsqueda por término'),
});
export type PaginacionQuery = z.infer<typeof PaginacionQuerySchema>;
