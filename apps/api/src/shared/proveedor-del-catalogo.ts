import { BadRequestException } from '@nestjs/common';
import type { Proveedor } from '@gafer/contracts';

/**
 * Exige que el proveedor exista en el catálogo y esté activo (400 nombrando el campo) y devuelve su razón social tal
 * como figura allí, para que un mismo proveedor no quede escrito de varias formas.
 */
export function razonSocialVigente(proveedor: Pick<Proveedor, 'razonSocial' | 'estado'> | null): string {
  if (proveedor?.estado === 'ACTIVO') return proveedor.razonSocial;
  const mensaje = proveedor
    ? 'El proveedor está inactivo. Actívelo en Mantenimiento › Proveedores o elija otro.'
    : 'El proveedor no está en el catálogo. Regístrelo en Mantenimiento › Proveedores o elija otro.';
  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: [`proveedor: ${mensaje}`],
    errors: [{ path: 'proveedor', message: mensaje }],
  });
}
