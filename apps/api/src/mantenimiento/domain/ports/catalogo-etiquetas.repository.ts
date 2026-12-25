import type { CatalogoEtiquetas } from '@gafer/contracts';

/** Etiquetas editables de los códigos fijos (presentación de insumo, tipo de equipo, tipo de cebo). */
export interface CatalogoEtiquetasRepository {
  listar(): Promise<CatalogoEtiquetas[]>;
  guardar(catalogo: CatalogoEtiquetas): Promise<void>;
}

export const CATALOGO_ETIQUETAS_REPOSITORY = Symbol('CATALOGO_ETIQUETAS_REPOSITORY');
