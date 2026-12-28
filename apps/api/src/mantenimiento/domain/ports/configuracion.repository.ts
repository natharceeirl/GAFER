import type { CatalogosPersonalizados } from '../catalogos-personalizados';
import { ConfiguracionSistema } from '../configuracion-sistema';

export interface ConfiguracionRepository {
  obtener(): Promise<ConfiguracionSistema>;
  guardar(config: ConfiguracionSistema): Promise<void>;
}

export interface ConfiguracionCatalogosRepository extends Pick<ConfiguracionRepository, 'obtener'> {
  actualizarCatalogosPersonalizados<T>(actualizar: (catalogos: CatalogosPersonalizados) => T): Promise<T>;
}

export const CONFIGURACION_REPOSITORY = Symbol('CONFIGURACION_REPOSITORY');
