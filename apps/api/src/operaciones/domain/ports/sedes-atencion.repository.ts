import { SedeAtencion } from '@gafer/contracts';

export const SEDES_ATENCION_REPOSITORY = Symbol('SEDES_ATENCION_REPOSITORY');

export interface SedesAtencionRepository {
  /** Sedes activas de clientes activos con al menos un servicio atendible (activo y no concluido ni cancelado). */
  listarSedesActivas(): Promise<SedeAtencion[]>;
}
