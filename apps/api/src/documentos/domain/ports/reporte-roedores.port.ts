import type { ReporteRoedores } from '@gafer/contracts';
import type { ActorDocumento, EstadoDocumento } from '../documento';
import { ContextoTransaccional } from './numerador-correlativo.port';

/**
 * Informe (documento INFORME) de la inspección de la visita del reporte: de él salen las secciones de texto del reporte
 * (observaciones, recomendaciones, personal, insumos, horas, técnicos) con sus correcciones (spec §4).
 */
export interface InformeDeLaVisita {
  id: string;
  /** `null` mientras el informe no se aprueba. */
  codigo: string | null;
  estado: EstadoDocumento;
}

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
  /** Informe vigente (no anulado) de la inspección del reporte, o `null` si la visita no tiene informe. */
  informeDeLaVisita(reporte: ReporteRoedores): Promise<InformeDeLaVisita | null>;
}
export const REPORTE_ROEDORES_ORIGEN = Symbol('REPORTE_ROEDORES_ORIGEN');

export interface ReporteRoedoresRepository {
  /**
   * Documento del reporte vigente (no anulado; el más reciente) de la visita, o `null`. Reserva la visita hasta que
   * termina la transacción: dos pedidos simultáneos se atienden uno después del otro y el segundo ve el reporte del primero.
   */
  buscarVigenteDeLaVisita(visitaId: string, contexto: ContextoTransaccional): Promise<string | null>;
  /** Guarda los datos congelados del reporte (versión 1). Una vez guardados no se modifican. */
  guardar(documentoId: string, reporte: ReporteRoedores, contexto?: ContextoTransaccional): Promise<void>;
  /**
   * Spec §4: regenerar el reporte agrega una versión nueva de sus datos congelados (2, 3, ...); las anteriores se
   * conservan sin cambios. Devuelve el número de la versión agregada, que pasa a ser la vigente.
   */
  guardarVersion(documentoId: string, reporte: ReporteRoedores, actor: ActorDocumento, contexto?: ContextoTransaccional): Promise<number>;
  /** Datos congelados vigentes (la versión más reciente) del documento, o `null` si no es un reporte de roedores. */
  buscar(documentoId: string): Promise<ReporteRoedores | null>;
}
export const REPORTE_ROEDORES_REPOSITORY = Symbol('REPORTE_ROEDORES_REPOSITORY');
