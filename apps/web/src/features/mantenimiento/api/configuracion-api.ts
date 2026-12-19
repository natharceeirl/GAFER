import type { ConfiguracionSistema, ConfiguracionSistemaActualizacion } from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';

const RUTA = '/mantenimiento/configuracion';

export function obtenerConfiguracion(): Promise<ConfiguracionSistema> {
  return apiFetch<ConfiguracionSistema>(RUTA);
}

export function actualizarConfiguracion(cuerpo: ConfiguracionSistemaActualizacion): Promise<ConfiguracionSistema> {
  return apiFetch<ConfiguracionSistema>(RUTA, { metodo: 'PATCH', cuerpo });
}
