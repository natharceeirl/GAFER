import type { TipoServicio } from '@gafer/contracts';
import { ConsumoAgrupado, InspeccionPorTipo, LineaConsumoCliente } from '../estadisticas-operacion';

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
  /**
   * Las mismas líneas sumadas en la base por cliente, insumo y unidad registrada (resumen de clientes, spec §11): una
   * fila por grupo en lugar de una por línea, para que el resumen escale a miles de clientes (spec §1.2).
   */
  consumosPorCliente(filtro: FiltroInspeccionesEjecutadas): Promise<ConsumoAgrupado[]>;
}

export const ESTADISTICAS_OPERACION_REPOSITORY = Symbol('ESTADISTICAS_OPERACION_REPOSITORY');
