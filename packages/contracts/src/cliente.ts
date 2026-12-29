import { z } from 'zod';
import { RucSchema, TelefonoSchema } from './comun';

/**
 * Spec §7.1: "Para personas naturales: código 12345678910 y serán creados bajo el cliente VARIOS". Cada persona
 * natural es una sede (proyecto) de este cliente, con su DNI. La migración 032 lo crea.
 */
export const CLIENTE_VARIOS = { ruc: '12345678910', codigoCorto: 'VARIOS' } as const;

export function esClienteVarios(cliente: { codigoCorto: string }): boolean {
  return cliente.codigoCorto === CLIENTE_VARIOS.codigoCorto;
}

export const EstadoActivoInactivoSchema = z.enum(['ACTIVO', 'INACTIVO']);
export type EstadoActivoInactivo = z.infer<typeof EstadoActivoInactivoSchema>;

const CodigoCortoSchema = z
  .string()
  .regex(/^[A-Z0-9_-]{3,20}$/, 'De 3 a 20 caracteres en mayúsculas (letras, números, _ o -), sin espacios');

export const ClienteSchema = z.object({
  id: z.string().uuid(),
  codigoCorto: CodigoCortoSchema,
  razonSocial: z.string().min(1),
  rucODni: z.string().min(1),
  estado: EstadoActivoInactivoSchema,
});
export type Cliente = z.infer<typeof ClienteSchema>;

const CorreoSchema = z.string().email();

/** Campos personalizados del cliente; los teléfonos y correos adicionales se validan igual que los principales. */
const CamposExtraSchema = z
  .object({
    telefonosAdicionales: z.array(TelefonoSchema).optional(),
    correosAdicionales: z.array(CorreoSchema).optional(),
  })
  .catchall(z.unknown());

/** Spec §7.1 — datos que se aceptan al registrar un cliente. */
export const ClienteRegistroSchema = z.object({
  razonSocial: z.string().min(1).describe('Razón social legal'),
  ruc: RucSchema.describe('RUC exacto de 11 dígitos'),
  codigoCorto: CodigoCortoSchema.describe('Código corto de 3 a 20 caracteres con letras mayúsculas, números, guiones y guiones bajos'),
  direccionFiscal: z.string().min(1).describe('Dirección fiscal'),
  giroNegocio: z.string().min(1).describe('Giro de negocio'),
  contactoNombre: z.string().min(1).describe('Persona de contacto'),
  contactoCargo: z.string().min(1).describe('Cargo del contacto'),
  contactoTelefono: TelefonoSchema.describe('Teléfono o celular'),
  contactoCorreo: CorreoSchema.describe('Correo electrónico válido'),
  camposExtra: CamposExtraSchema.optional().describe('Campos personalizados extra'),
});
export type ClienteRegistro = z.infer<typeof ClienteRegistroSchema>;

/** Datos que se pueden corregir de un cliente ya registrado: todos opcionales, salvo el RUC y el código corto, que no cambian. */
export const ClienteActualizacionSchema = ClienteRegistroSchema.omit({ ruc: true, codigoCorto: true }).partial();
export type ClienteActualizacion = z.infer<typeof ClienteActualizacionSchema>;

/** Cliente tal como lo devuelve el servidor. Un contacto adicional antiguo mal escrito no impide leerlo. */
export const ClienteDetalleSchema = ClienteRegistroSchema.extend({
  id: z.string().uuid(),
  estado: EstadoActivoInactivoSchema,
  camposExtra: z.record(z.unknown()).optional().describe('Campos personalizados extra'),
});
export type ClienteDetalle = z.infer<typeof ClienteDetalleSchema>;
