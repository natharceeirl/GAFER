import { SedeAtencion, UltimaVisitaServicio } from '@gafer/contracts';

export const SEDES_ATENCION_REPOSITORY = Symbol('SEDES_ATENCION_REPOSITORY');

export interface SedesAtencionRepository {
  /** Sedes activas de clientes activos con al menos un servicio atendible (activo y no concluido ni cancelado). */
  listarSedesActivas(): Promise<SedeAtencion[]>;
  /** Última visita cerrada de un solo servicio, para precargar el formulario que el técnico abre (§8.2). */
  obtenerUltimaVisita(servicioId: string): Promise<UltimaVisitaServicio | null>;
}
