import { BadRequestException } from '@nestjs/common';
import { esClienteVarios } from '@gafer/contracts';

/**
 * Spec §7.1: las personas naturales se registran como sedes del cliente VARIOS, cada una con su DNI. Una sede de VARIOS
 * sin DNI, o una sede de otro cliente con DNI, se rechaza.
 */
export function exigirDniSegunCliente(cliente: { codigoCorto: string }, dniPersona: string | null | undefined): void {
  if (esClienteVarios(cliente) && !dniPersona) {
    throw new BadRequestException('Las sedes del cliente VARIOS son personas naturales: indique su DNI (8 dígitos)');
  }
  if (!esClienteVarios(cliente) && dniPersona) {
    throw new BadRequestException('El DNI de persona natural se registra solo en las sedes del cliente VARIOS');
  }
}
