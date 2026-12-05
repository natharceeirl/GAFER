import type { CargoPersonal, EstadoMapaSync, TipoDispositivo, TipoEstacion } from '@gafer/contracts';

/** A qué proyecto y visita programada pertenece una inspección, tal como lo necesita el mapa. */
export interface ContextoInspeccionMapa {
  proyectoId: string;
  /** null si no se pudo determinar la visita; `motivoSinVisita` explica por qué. */
  visitaId: string | null;
  motivoSinVisita?: string;
  /**
   * true si no hay ninguna visita del servicio en la fecha de ejecución (atención en sede sin programar, decisión
   * C12). Con varias visitas ese día no se marca: no se sabe a cuál pertenece y no se crea otra (GAF-114).
   */
  sinVisitaProgramada?: boolean;
}

/** Quién atendió la sede sin visita programada (GAF-114). */
export interface AtencionEnSede {
  /** Técnico titular de la visita que se crea; null si la atendió un Supervisor o Administrador. */
  titularId: string | null;
  /** Quien sincronizó las estaciones; queda en la auditoría. */
  actorId: string | null;
  /**
   * Día (AAAA-MM-DD, Lima) en que se trabajó en el campo, según la operación más temprana. La app sin señal crea la
   * inspección al sincronizar, así que su fecha de ejecución puede ser otra; sin este dato se usa la de la inspección.
   */
  fecha?: string;
}

export interface EstacionRegistradaPlano {
  id: string;
  numero: number;
  tipoEstacion: TipoEstacion;
  /** GAF-102: tipo con que se registró la estación. */
  tipoDispositivo?: TipoDispositivo;
}

/** Lo que necesita el puente entre la sincronización de campo y el Mapa Murino (GAF-62). */
export interface MapaSyncRepository {
  /**
   * La visita es la que tiene vinculada la inspección; si no tiene, la única visita del mismo servicio en la fecha
   * de ejecución (o en `fechaCampo`, el día en que se trabajó en el campo, si se conoce). Devuelve null si la
   * inspección no existe.
   */
  contextoDeInspeccion(inspeccionId: string, fechaCampo?: string): Promise<ContextoInspeccionMapa | null>;
  /**
   * GAF-114: la inspección se hizo sin visita programada. En una sola transacción y con la inspección bloqueada crea
   * la visita de la atención (origen ATENCION_EN_SEDE, en `atencion.fecha` o la fecha de ejecución, EN_CURSO, con `titularId`), la
   * vincula a la inspección (`inspecciones.visita_id`) y lo audita a nombre de `actorId` (quien sincronizó). Es idempotente: si la inspección ya quedó
   * vinculada, o si mientras tanto apareció una visita del servicio ese día, devuelve el contexto sin crear otra.
   * Devuelve null si la inspección no existe.
   */
  vincularAtencionEnSede(inspeccionId: string, atencion: AtencionEnSede): Promise<ContextoInspeccionMapa | null>;
  /** Estaciones que alguna vez ocuparon un número en el plano, incluidas las retiradas. */
  estacionesDelPlano(planoId: string): Promise<EstacionRegistradaPlano[]>;
  /** Cargo de cada persona del personal indicada; las que no existen no aparecen. */
  cargosDePersonal(personalIds: readonly string[]): Promise<Map<string, CargoPersonal>>;
  guardarEstado(inspeccionId: string, estado: EstadoMapaSync): Promise<void>;
  buscarEstado(inspeccionId: string): Promise<EstadoMapaSync | null>;
  /** ¿El técnico participa en la inspección? (GAF-104: un técnico solo consulta lo de sus inspecciones.) */
  participaEnInspeccion(inspeccionId: string, personalId: string): Promise<boolean>;
}

export const MAPA_SYNC_REPOSITORY = Symbol('MAPA_SYNC_REPOSITORY');
