import type { CargoPersonal, EstadoMapaSync, TipoEstacion } from '@gafer/contracts';

/** A qué proyecto y visita programada pertenece una inspección, tal como lo necesita el mapa. */
export interface ContextoInspeccionMapa {
  proyectoId: string;
  /** null si no se pudo determinar la visita; `motivoSinVisita` explica por qué. */
  visitaId: string | null;
  motivoSinVisita?: string;
}

export interface EstacionRegistradaPlano {
  id: string;
  numero: number;
  tipoEstacion: TipoEstacion;
}

/** Lo que necesita el puente entre la sincronización de campo y el Mapa Murino (GAF-62). */
export interface MapaSyncRepository {
  /**
   * La visita es la que tiene vinculada la inspección; si no tiene, la única visita del mismo servicio en la fecha
   * de ejecución. Devuelve null si la inspección no existe.
   */
  contextoDeInspeccion(inspeccionId: string): Promise<ContextoInspeccionMapa | null>;
  /** Estaciones que alguna vez ocuparon un número en el plano, incluidas las retiradas. */
  estacionesDelPlano(planoId: string): Promise<EstacionRegistradaPlano[]>;
  /** Cargo de cada persona del personal indicada; las que no existen no aparecen. */
  cargosDePersonal(personalIds: readonly string[]): Promise<Map<string, CargoPersonal>>;
  guardarEstado(inspeccionId: string, estado: EstadoMapaSync): Promise<void>;
  buscarEstado(inspeccionId: string): Promise<EstadoMapaSync | null>;
}

export const MAPA_SYNC_REPOSITORY = Symbol('MAPA_SYNC_REPOSITORY');
