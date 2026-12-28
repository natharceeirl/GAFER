import { CatalogoEtiquetasIdSchema, type CatalogoEtiquetasId, type OpcionEtiquetada } from '@gafer/contracts';

export const CATALOGOS_PERSONALIZADOS = 'catalogosPersonalizados';

export interface OpcionPersonalizada extends OpcionEtiquetada {
  activo: boolean;
}

export type CatalogosPersonalizados = Partial<Record<CatalogoEtiquetasId, OpcionPersonalizada[]>>;

export function leerCatalogosPersonalizados(parametros: Record<string, unknown>): CatalogosPersonalizados {
  const valor = parametros[CATALOGOS_PERSONALIZADOS];
  const catalogos: CatalogosPersonalizados = {};
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return catalogos;

  for (const id of CatalogoEtiquetasIdSchema.options) {
    const opciones = (valor as Record<string, unknown>)[id];
    if (Array.isArray(opciones)) catalogos[id] = opciones.filter(esOpcionPersonalizada);
  }
  return catalogos;
}

function esOpcionPersonalizada(valor: unknown): valor is OpcionPersonalizada {
  if (!valor || typeof valor !== 'object') return false;
  const opcion = valor as Partial<OpcionPersonalizada>;
  return typeof opcion.codigo === 'string' && typeof opcion.etiqueta === 'string' && typeof opcion.activo === 'boolean';
}
