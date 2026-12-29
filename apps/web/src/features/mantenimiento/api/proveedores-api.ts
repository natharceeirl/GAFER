import type { Proveedor, ProveedorActualizacion, ProveedorRegistro } from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';

const RUTA = '/mantenimiento/proveedores';

export function listarProveedores(): Promise<Proveedor[]> {
  return apiFetch<{ items: Proveedor[] }>(RUTA).then((r) => r.items);
}

export function crearProveedor(cuerpo: ProveedorRegistro): Promise<Proveedor> {
  return apiFetch<Proveedor>(RUTA, { metodo: 'POST', cuerpo });
}

export function actualizarProveedor(id: string, cuerpo: ProveedorActualizacion): Promise<Proveedor> {
  return apiFetch<Proveedor>(`${RUTA}/${id}`, { metodo: 'PATCH', cuerpo });
}
