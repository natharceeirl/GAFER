import type { ContenidoInforme, ReporteRoedores } from '@gafer/contracts';
import type { AccionCorrectivaPendiente } from '../reporte-roedores-programa';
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
  /**
   * Reporte de roedores congelado del documento, con la inspección de su visita y el informe donde se corrigen sus textos;
   * `null` si el documento no es un reporte de roedores.
   */
  reporteParaContenido(id: string): Promise<{ reporte: ReporteRoedores; inspeccionId: string | null; informeId: string | null } | null>;
  /** Recomendaciones de visitas anteriores del programa que siguen pendientes (§10.2). */
  accionesDelReporte(id: string, inspeccionId: string, recomendaciones: readonly string[]): Promise<AccionCorrectivaPendiente[]>;
  /** Con `documentoId`, aplica las correcciones guardadas del documento (Spec §4). */
  cargarContenido(inspeccionId: string, firmaCliente: string | null, evidencias: readonly EvidenciaRegistrada[], documentoId?: string): Promise<{
    contenido: Omit<ContenidoInforme, 'imagenes'>;
    firmas: FirmaInformeResuelta[];
  }>;
  firmasParaContenido(inspeccionId: string, firmaCliente: string | null, evidencias: readonly EvidenciaRegistrada[]): Promise<FirmaInformeResuelta[]>;
}

export const DATOS_CONTENIDO_INFORME = Symbol('DATOS_CONTENIDO_INFORME');
