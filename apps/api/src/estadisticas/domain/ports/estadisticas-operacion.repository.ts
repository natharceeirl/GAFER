import type { TipoServicio } from '@gafer/contracts';
import { InspeccionPorTipo, LineaConsumoCliente } from '../estadisticas-operacion';

/** Lecturas de servicios por tipo y consumo de insumos. Las definiciones están en @gafer/contracts (estadisticas-operacion.ts). */
export interface FiltroInspeccionesEjecutadas {
  desde: string;
  hasta: string;
  clienteId?: string;
  proyectoId?: string;
  tecnicoId?: string;
  tipoServicio?: TipoServicio;
}

export interface EstadisticasOperacionRepository {
  /** Inspecciones ejecutadas del período, con el tipo de su servicio contratado. */
  inspeccionesPorTipo(filtro: FiltroInspeccionesEjecutadas): Promise<InspeccionPorTipo[]>;
  /**
   * Insumos congelados en el cierre de las inspecciones ejecutadas del período, con el insumo del catálogo actual y el
   * cliente de la inspección.
   */
  lineasDeConsumo(filtro: FiltroInspeccionesEjecutadas): Promise<LineaConsumoCliente[]>;
}

export const ESTADISTICAS_OPERACION_REPOSITORY = Symbol('ESTADISTICAS_OPERACION_REPOSITORY');
