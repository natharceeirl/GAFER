import type { CertificadoSaneamiento, ProductoCertificado, TipoServicio } from '@gafer/contracts';
import type { EstadoDocumento } from '../documento';
import { ContextoTransaccional } from './numerador-correlativo.port';

/** Inspección y servicio contratado de los que sale un informe, con lo que el certificado necesita congelar. */
export interface ServicioCertificable {
  inspeccion: {
    id: string;
    codigo: string;
    /** AAAA-MM-DD; `null` si la inspección no registró fecha de ejecución. */
    fechaEjecucion: string | null;
  };
  servicio: {
    id: string;
    tipo: TipoServicio;
    requiereCertificado: boolean;
    /** Días de vigencia del certificado; `null` si el servicio no los tiene configurados. */
    vigenciaDias: number | null;
    areaTratarM2: number | null;
  };
  /** Productos aplicados según el snapshot congelado al cierre de la inspección, sin repetir. */
  productos: ProductoCertificado[];
}

export interface CertificadoOrigenPort {
  /** Inspección y servicio de la inspección dada, o `null` si no existe. */
  servicioDeInspeccion(inspeccionId: string, contexto?: ContextoTransaccional): Promise<ServicioCertificable | null>;
}
export const CERTIFICADO_ORIGEN = Symbol('CERTIFICADO_ORIGEN');

/** Certificado ya emitido para un informe, tal como lo muestra el detalle del informe. */
export interface CertificadoEmitidoLectura {
  documentoId: string;
  codigo: string;
  estado: EstadoDocumento;
  fechaEmision: string;
  vigenteHasta: string;
}

/** Certificado de un informe: su documento y sus datos congelados. */
export interface CertificadoGuardado {
  documentoId: string;
  datos: CertificadoSaneamiento;
}

export interface CertificadoRepository {
  /** Congela los datos del certificado. Un informe tiene a lo sumo un certificado no anulado. */
  guardar(documentoId: string, datos: CertificadoSaneamiento, contexto?: ContextoTransaccional): Promise<void>;
  /** Datos congelados del documento CERTIFICADO, o `null` si el documento no es un certificado. */
  buscar(documentoId: string): Promise<CertificadoSaneamiento | null>;
  /** Certificado no anulado del informe, o `null` si no tiene. */
  buscarPorInforme(informeId: string, contexto?: ContextoTransaccional): Promise<CertificadoEmitidoLectura | null>;
}
export const CERTIFICADO_REPOSITORY = Symbol('CERTIFICADO_REPOSITORY');

/** Reloj de la sugerencia de fechas del certificado (pruebas). */
export const RELOJ_CERTIFICADO = Symbol('RELOJ_CERTIFICADO');
