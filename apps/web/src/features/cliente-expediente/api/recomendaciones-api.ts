import { ErrorApi } from '../../../shared/api/errores';
import { apiFetch } from '../../../shared/api/http-client';

export interface RecomendacionCliente {
  texto: string;
  veces: number;
  ultimaFecha: string;
  cumplida: boolean;
  fechaCumplimiento: string | null;
  marcadoPor: string | null;
}

export interface RecomendacionesCliente {
  items: RecomendacionCliente[];
}

export type CambioCumplimiento = Pick<RecomendacionCliente, 'texto' | 'cumplida'>;

const rutaRecomendaciones = (clienteId: string) => `/estadisticas/clientes/${encodeURIComponent(clienteId)}/recomendaciones`;

export async function obtenerRecomendacionesCliente(clienteId: string): Promise<RecomendacionesCliente> {
  try {
    const respuesta = await apiFetch<RecomendacionesCliente | undefined>(rutaRecomendaciones(clienteId));
    return respuesta ?? { items: [] };
  } catch (error) {
    if (error instanceof ErrorApi && error.status === 404) return { items: [] };
    throw error;
  }
}

export async function actualizarCumplimientoRecomendacion(clienteId: string, cambio: CambioCumplimiento): Promise<void> {
  await apiFetch(`${rutaRecomendaciones(clienteId)}/cumplimiento`, { metodo: 'PATCH', cuerpo: cambio });
}
