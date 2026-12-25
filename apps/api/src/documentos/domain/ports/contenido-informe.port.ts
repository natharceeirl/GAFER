import type { ContenidoInforme } from '@gafer/contracts';
import type { EvidenciaRegistrada } from './evidencias-inspeccion.port';
import type { FirmanteInterno } from './pdf.ports';

export interface FirmaInformeResuelta {
  id: string;
  etiqueta: string;
  bytes: Buffer | null;
  evidencia?: EvidenciaRegistrada;
  firmante: FirmanteInterno | null;
}

export interface DatosContenidoInformePort {
  documentoParaContenido(id: string): Promise<{ inspeccion_id: string | null; firma_cliente: string | null } | undefined>;
  /** Con `documentoId`, aplica las correcciones guardadas del documento (Spec §4). */
  cargarContenido(inspeccionId: string, firmaCliente: string | null, evidencias: readonly EvidenciaRegistrada[], documentoId?: string): Promise<{
    contenido: Omit<ContenidoInforme, 'imagenes'>;
    firmas: FirmaInformeResuelta[];
  }>;
  firmasParaContenido(inspeccionId: string, firmaCliente: string | null, evidencias: readonly EvidenciaRegistrada[]): Promise<FirmaInformeResuelta[]>;
}

export const DATOS_CONTENIDO_INFORME = Symbol('DATOS_CONTENIDO_INFORME');
