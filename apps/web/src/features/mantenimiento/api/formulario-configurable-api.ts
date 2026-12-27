import type {
  CampoPersonalizado,
  CampoPersonalizadoActualizacion,
  CampoPersonalizadoRegistro,
  CatalogoEtiquetas,
  CatalogoEtiquetasActualizacion,
  CatalogoEtiquetasId,
  OpcionEtiquetada,
} from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';
import type { CatalogosPersonalizados, OpcionPersonalizada } from '../model/catalogos-etiquetas';

/** Etiquetas editables de presentaciones de insumo, tipos de equipo y tipos de cebo (§13). */
export function listarEtiquetasCatalogo(): Promise<CatalogoEtiquetas[]> {
  return apiFetch<CatalogoEtiquetas[]>('/mantenimiento/etiquetas-catalogo');
}

export function actualizarEtiquetasCatalogo(id: CatalogoEtiquetasId, opciones: OpcionEtiquetada[]): Promise<CatalogoEtiquetas> {
  const cuerpo: CatalogoEtiquetasActualizacion = { opciones };
  return apiFetch<CatalogoEtiquetas>(`/mantenimiento/etiquetas-catalogo/${id}`, { metodo: 'PUT', cuerpo });
}

export function listarCatalogosPersonalizados(): Promise<CatalogosPersonalizados> {
  return apiFetch<CatalogosPersonalizados>('/mantenimiento/catalogos-personalizados');
}

export function agregarOpcionPersonalizada(id: CatalogoEtiquetasId, cuerpo: OpcionEtiquetada): Promise<OpcionPersonalizada> {
  return apiFetch<OpcionPersonalizada>(`/mantenimiento/catalogos-personalizados/${id}`, { metodo: 'POST', cuerpo });
}

export function editarOpcionPersonalizada(
  id: CatalogoEtiquetasId,
  codigo: string,
  cuerpo: { etiqueta: string } | { activo: boolean },
): Promise<OpcionPersonalizada> {
  return apiFetch<OpcionPersonalizada>(`/mantenimiento/catalogos-personalizados/${id}/${encodeURIComponent(codigo)}`, {
    metodo: 'PATCH',
    cuerpo,
  });
}

/** Campos que el Administrador agrega a los bloques del formulario de campo (§4.5), activos e inactivos. */
export function listarCamposPersonalizados(): Promise<CampoPersonalizado[]> {
  return apiFetch<CampoPersonalizado[]>('/mantenimiento/campos-personalizados');
}

export function crearCampoPersonalizado(datos: CampoPersonalizadoRegistro): Promise<CampoPersonalizado> {
  return apiFetch<CampoPersonalizado>('/mantenimiento/campos-personalizados', { metodo: 'POST', cuerpo: datos });
}

export function actualizarCampoPersonalizado(id: string, cambios: CampoPersonalizadoActualizacion): Promise<CampoPersonalizado> {
  return apiFetch<CampoPersonalizado>(`/mantenimiento/campos-personalizados/${id}`, { metodo: 'PATCH', cuerpo: cambios });
}
