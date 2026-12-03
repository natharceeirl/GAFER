import { RegistroDrt } from '../estadisticas-drt';

/** GAF-106: lecturas de las estadísticas DRT. Las definiciones de cada métrica están en @gafer/contracts (estadisticas-drt.ts). */
export interface FiltroRegistrosDrt {
  desde: string;
  hasta: string;
  clienteId?: string;
  proyectoId?: string;
}

export interface EstadisticasDrtRepository {
  /** Inspecciones ejecutadas del período con un acta DRT sincronizada, cada una con su último acta. */
  registrosDrt(filtro: FiltroRegistrosDrt): Promise<RegistroDrt[]>;
  /** Nombre de cada plano indicado (el área de sus estaciones); los que no existen no figuran. */
  nombresDePlanos(planoIds: string[]): Promise<Map<string, string>>;
}

export const ESTADISTICAS_DRT_REPOSITORY = Symbol('ESTADISTICAS_DRT_REPOSITORY');
