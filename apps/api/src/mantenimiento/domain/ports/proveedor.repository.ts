import type { Proveedor, ProveedorRegistro } from '@gafer/contracts';

export const PROVEEDOR_REPOSITORY = Symbol('PROVEEDOR_REPOSITORY');

export interface ProveedorRepository {
  /** Todo el catálogo, activos e inactivos, por razón social. */
  listar(): Promise<Proveedor[]>;
  buscarPorId(id: string): Promise<Proveedor | null>;
  /** Sin distinguir mayúsculas. */
  buscarPorRazonSocial(razonSocial: string): Promise<Proveedor | null>;
  crear(datos: ProveedorRegistro): Promise<Proveedor>;
  /**
   * Guarda el proveedor. Si cambió la razón social, los insumos que lo tenían como proveedor habitual pasan al nombre
   * nuevo; los movimientos de inventario conservan el nombre con que se registraron.
   */
  actualizar(proveedor: Proveedor, razonSocialAnterior: string): Promise<Proveedor>;
}
