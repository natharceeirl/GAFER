import { z } from 'zod';
import { RucSchema, TelefonoSchema } from './comun';
import { EstadoActivoInactivoSchema } from './cliente';

/** El mismo largo con que las entradas de inventario y los insumos guardan el nombre del proveedor. */
export const LARGO_MAXIMO_PROVEEDOR = 150;

/** Quita los espacios de los extremos y deja uno solo entre palabras. */
export function limpiarNombreProveedor(nombre: string): string {
  return nombre.trim().replace(/\s+/g, ' ');
}

/** Dos nombres son el mismo proveedor si solo difieren en mayúsculas o espacios. */
export function mismoProveedor(a: string, b: string): boolean {
  return limpiarNombreProveedor(a).toLowerCase() === limpiarNombreProveedor(b).toLowerCase();
}

/** Proveedor de insumos. Los movimientos de inventario guardan el nombre como texto: renombrarlo no los cambia. */
export const ProveedorSchema = z.object({
  id: z.string().uuid(),
  razonSocial: z
    .string()
    .transform(limpiarNombreProveedor)
    .pipe(
      z
        .string()
        .min(1, 'Ingrese la razón social')
        .max(LARGO_MAXIMO_PROVEEDOR, `La razón social admite como máximo ${LARGO_MAXIMO_PROVEEDOR} caracteres`),
    )
    .describe('Razón social; única sin distinguir mayúsculas ni espacios'),
  ruc: RucSchema.nullish().describe('RUC de 11 dígitos'),
  contactoNombre: z.string().trim().max(150, 'El contacto admite como máximo 150 caracteres').nullish().describe('Persona de contacto'),
  contactoTelefono: TelefonoSchema.nullish().describe('Teléfono o celular'),
  contactoCorreo: z.string().max(150, 'El correo admite como máximo 150 caracteres').email().nullish().describe('Correo electrónico válido'),
  estado: EstadoActivoInactivoSchema,
});
export type Proveedor = z.infer<typeof ProveedorSchema>;

export const ProveedorRegistroSchema = ProveedorSchema.omit({ id: true, estado: true });
export type ProveedorRegistro = z.infer<typeof ProveedorRegistroSchema>;

/** Cualquier dato del alta y el estado: un proveedor no se borra, se desactiva. */
export const ProveedorActualizacionSchema = ProveedorSchema.omit({ id: true }).partial();
export type ProveedorActualizacion = z.infer<typeof ProveedorActualizacionSchema>;
