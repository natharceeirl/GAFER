import type { TipoServicio } from '@gafer/contracts';
import type { ClienteUltimoServicioFila } from '../clientes-sin-servicio';

/**
 * GAF-71: lecturas del panel de control (resumen de clientes y control de actividades).
 * Las definiciones de cada métrica están en @gafer/contracts (estadisticas.ts).
 */
export interface PeriodoConsulta {
  desde: string;
  hasta: string;
  /** Hoy en Lima (AAAA-MM-DD): las visitas posteriores aún no cuentan como programadas. */
  hoy: string;
}

/** Filtros del control de actividades (spec §11): técnico, cliente, sede y tipo de servicio. */
export interface FiltroActividades {
  tecnicoId?: string;
  clienteId?: string;
  proyectoId?: string;
  tipoServicio?: TipoServicio;
}

export interface ResumenClienteDatos {
  clienteId: string;
  codigoCorto: string;
  razonSocial: string;
  ultimoServicio: string | null;
  proximaVisita: string | null;
  proximoVencimiento: string | null;
  visitasProgramadas: number;
  visitasEjecutadas: number;
}

export interface ActividadTecnicoDatos {
  /** null: visitas del período sin técnico titular. */
  tecnicoId: string | null;
  tecnicoNombre: string | null;
  visitasProgramadas: number;
  visitasEjecutadas: number;
  inspeccionesCerradas: number;
  inspeccionesAbiertas: number;
}

export interface PanelEstadisticasRepository {
  /**
   * Clientes activos, ordenados por código corto. Con `tipoServicio`, solo los clientes con un servicio de ese tipo y
   * las métricas de esos servicios.
   */
  resumenClientes(filtro: PeriodoConsulta & { tipoServicio?: TipoServicio }): Promise<ResumenClienteDatos[]>;
  /** Técnicos operadores activos (o el indicado) y una fila sin titular (tecnicoId null), con los filtros indicados. */
  actividadTecnicos(filtro: PeriodoConsulta & FiltroActividades): Promise<ActividadTecnicoDatos[]>;
  /**
   * Último servicio de cada cliente activo. Con `tipoServicio`, solo los clientes con un servicio ACTIVO de ese tipo,
   * el último servicio de ese tipo y, como `alta`, la contratación del primero de esos servicios.
   */
  clientesUltimoServicio(tipoServicio?: TipoServicio): Promise<ClienteUltimoServicioFila[]>;
}

export const PANEL_ESTADISTICAS_REPOSITORY = Symbol('PANEL_ESTADISTICAS_REPOSITORY');
