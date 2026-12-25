import type { CorreccionRegistrada } from '@gafer/contracts';
import type { AnexoConInsumo } from '../contenido-pdf-inspeccion';
import type { DiferenciaContenido } from '../correccion-contenido';
import type { ActorDocumento, EstadoDocumento } from '../documento';
import type { SeleccionPdf } from '../seleccion-pdf';
import type { AutorizacionCorreccion } from './correccion-contenido.port';
import type { ContextoTransaccional } from './numerador-correlativo.port';

/** Selección guardada del documento y su versión (0 si nunca se eligió). */
export interface SeleccionGuardada {
  seleccion: SeleccionPdf;
  version: number;
}

export interface RegistroSeleccion {
  actor: ActorDocumento;
  diferencias: DiferenciaContenido[];
  /** Versión que deja el guardado. */
  version: number;
  estadoDocumento: EstadoDocumento;
  autorizadoPor: AutorizacionCorreccion | null;
}

/** Anexos y fotografías elegidos para el PDF del informe (Spec §4, §6.1, §9). */
export interface SeleccionPdfRepository {
  seleccion(documentoId: string, contexto?: ContextoTransaccional): Promise<SeleccionGuardada>;
  guardar(documentoId: string, guardada: SeleccionGuardada, actor: ActorDocumento, contexto?: ContextoTransaccional): Promise<void>;
  /** Un evento inmutable de auditoría por cambio, en la misma transacción que el guardado. */
  registrar(documentoId: string, registro: RegistroSeleccion, contexto?: ContextoTransaccional): Promise<void>;
  /** Cambios registrados en la auditoría, del más reciente al más antiguo. */
  historial(documentoId: string): Promise<CorreccionRegistrada[]>;
}

/** Anexos de los insumos consumidos que imprimiría el PDF (con las correcciones del contenido ya aplicadas). */
export interface AnexosInformePort {
  anexosDelInforme(documentoId: string, inspeccionId: string): Promise<AnexoConInsumo[]>;
}

export const SELECCION_PDF_REPOSITORY = Symbol('SELECCION_PDF_REPOSITORY');
export const ANEXOS_INFORME = Symbol('ANEXOS_INFORME');
