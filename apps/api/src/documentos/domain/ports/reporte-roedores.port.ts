import type { ReporteRoedores } from '@gafer/contracts';
import { ContextoTransaccional } from './numerador-correlativo.port';

/**
 * Reporte de Inspección de Roedores (GAF-63): de dónde salen sus datos y dónde quedan congelados.
 * El mapa murino los calcula igual que para la web; el documento los guarda tal cual al crearse.
 */
export interface ReporteRoedoresOrigenPort {
  /**
   * Mapa del proyecto al cierre de la visita (sin visita, la última con estaciones registradas) y el cliente del
   * proyecto. Lanza 404 si el proyecto o la visita no existen y 409 si no hay estaciones registradas.
   */
  armar(proyectoId: string, visitaId?: string): Promise<{ clienteId: string; reporte: ReporteRoedores }>;
}
export const REPORTE_ROEDORES_ORIGEN = Symbol('REPORTE_ROEDORES_ORIGEN');

export interface ReporteRoedoresRepository {
  /** Guarda los datos congelados del reporte. Una vez guardados no se modifican. */
  guardar(documentoId: string, reporte: ReporteRoedores, contexto?: ContextoTransaccional): Promise<void>;
  /** Datos congelados del reporte del documento, o `null` si el documento no es un reporte de roedores. */
  buscar(documentoId: string): Promise<ReporteRoedores | null>;
}
export const REPORTE_ROEDORES_REPOSITORY = Symbol('REPORTE_ROEDORES_REPOSITORY');
