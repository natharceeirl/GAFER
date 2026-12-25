import type { DocumentoCarpeta, HistorialServiciosQuery, ServicioHistorial } from '@gafer/contracts';

/**
 * Expediente digital acumulativo del cliente (spec §1 y §3): historial completo de servicios y carpeta de PDF.
 * Las definiciones están en @gafer/contracts (expediente.ts).
 */
export type DocumentoCarpetaDatos = Omit<DocumentoCarpeta, 'ruta'>;

export interface ExpedienteClienteRepository {
  /** El cliente (de cualquier estado); null si no existe. */
  cliente(clienteId: string): Promise<{ codigoCorto: string } | null>;
  /** Una página de las inspecciones ejecutadas del cliente, en el orden pedido, y el total con los filtros. */
  historial(clienteId: string, consulta: HistorialServiciosQuery): Promise<{ total: number; items: ServicioHistorial[] }>;
  /** Documentos con PDF definitivo (APROBADO o ENVIADO), del más reciente al más antiguo. */
  carpeta(clienteId: string): Promise<DocumentoCarpetaDatos[]>;
}

export const EXPEDIENTE_CLIENTE_REPOSITORY = Symbol('EXPEDIENTE_CLIENTE_REPOSITORY');
