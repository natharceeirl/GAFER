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
  /** Clientes activos, ordenados por código corto. */
  resumenClientes(periodo: PeriodoConsulta): Promise<ResumenClienteDatos[]>;
  /** Técnicos operadores activos (o el indicado) y una fila sin titular (tecnicoId null). */
  actividadTecnicos(filtro: PeriodoConsulta & { tecnicoId?: string }): Promise<ActividadTecnicoDatos[]>;
}

export const PANEL_ESTADISTICAS_REPOSITORY = Symbol('PANEL_ESTADISTICAS_REPOSITORY');
