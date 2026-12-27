import { ClienteSchema } from '@gafer/contracts';

export type EstadoActivoInactivo = 'ACTIVO' | 'INACTIVO';

export class Cliente {
  constructor(
    public readonly id: string,
    public readonly codigoCorto: string,
    public readonly razonSocial: string,
    private estado: EstadoActivoInactivo = 'ACTIVO',
  ) {
    if (!ClienteSchema.shape.codigoCorto.safeParse(codigoCorto).success) {
      throw new Error('El código corto debe tener entre 3 y 20 caracteres con letras mayúsculas, números, guiones o guiones bajos');
    }
  }

  desactivar(): void {
    this.estado = 'INACTIVO';
  }

  getEstado(): EstadoActivoInactivo {
    return this.estado;
  }
}
