import type { EstadoMapaSync } from '@gafer/contracts';

/** Operación de campo ya aceptada, tal como la necesita el mapa. */
export interface OperacionAceptadaMapa {
  tipo: string;
  payload: Record<string, unknown>;
}

/**
 * Puerto hacia el Mapa Murino (GAF-62): recibe todas las operaciones aceptadas de la inspección, en orden, y devuelve
 * cómo quedó el mapa de la visita. No debe lanzar; si lo hace, la sincronización igual queda aceptada.
 */
export interface MapaSyncPort {
  ejecutar(inspeccionId: string, operaciones: OperacionAceptadaMapa[], opciones: { hayCambios: boolean }): Promise<EstadoMapaSync>;
}

export const MAPA_SYNC_PORT = Symbol('MAPA_SYNC_PORT');
