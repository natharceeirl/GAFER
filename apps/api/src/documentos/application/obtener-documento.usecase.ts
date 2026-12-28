import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { sugerenciaFechasCertificado, type CertificadoDeInforme, type CertificadoSaneamiento, type CrearReporteRoedores, type EvidenciaDocumento } from '@gafer/contracts';
import { fechaHoyLima } from '../../shared/fecha-hoy';
import { motivoNoEmitible, requiereCertificado } from '../domain/certificado-saneamiento';
import { CERTIFICADO_ORIGEN, CERTIFICADO_REPOSITORY, CertificadoOrigenPort, CertificadoRepository, RELOJ_CERTIFICADO } from '../domain/ports/certificado.port';
import {
  DOCUMENTO_REPOSITORY,
  DocumentoDetalleLectura,
  DocumentoRepository,
} from '../domain/ports/documento.repository';
import {
  InformeDeLaVisita,
  REPORTE_ROEDORES_ORIGEN,
  REPORTE_ROEDORES_REPOSITORY,
  ReporteRoedoresOrigenPort,
  ReporteRoedoresRepository,
} from '../domain/ports/reporte-roedores.port';
import { ESTADOS_REPORTE_REGENERABLE } from '../domain/documento';
import { VerificarEvidenciasUseCase } from './verificar-evidencias.usecase';

/** Detalle con las fotos y firmas de la inspección del documento y su estado de llegada (GAF-39). */
export interface DocumentoDetalleConEvidencias extends DocumentoDetalleLectura {
  /** Vacío si el documento no sale de una inspección. */
  evidencias: EvidenciaDocumento[];
  /** Solo en un INFORME: si su servicio requiere certificado, si hoy se puede emitir y el ya emitido. `null` en otros tipos. */
  certificado?: CertificadoDeInforme | null;
  /** Solo en un CERTIFICADO: sus datos congelados al emitirlo. `null` en otros tipos. */
  datosCertificado?: CertificadoSaneamiento | null;
  /** Visita y presentación originales para crear un reporte a partir de uno anulado. */
  origenReporte?: CrearReporteRoedores;
  /** Spec §4: en un reporte de roedores aún sin aprobar, de dónde sale cada parte para corregirlo. */
  correccionReporte?: CorreccionReporte;
}

/**
 * Cómo corregir un reporte de roedores antes de aprobarlo: las estaciones, en el mapa murino de su visita (y luego se
 * regenera); las secciones de texto, en el informe de esa visita.
 */
export interface CorreccionReporte {
  proyectoId: string;
  visitaId: string;
  /** AAAA-MM-DD */
  fechaVisita: string;
  /** Informe de la inspección de la visita; `null` si la visita no tiene informe. */
  informeVisita: InformeDeLaVisita | null;
}

@Injectable()
export class ObtenerDocumentoUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Optional() private readonly verificarEvidencias?: VerificarEvidenciasUseCase,
    @Optional() @Inject(CERTIFICADO_REPOSITORY) private readonly certificados?: CertificadoRepository,
    @Optional() @Inject(CERTIFICADO_ORIGEN) private readonly origenCertificado?: CertificadoOrigenPort,
    @Optional() @Inject(REPORTE_ROEDORES_REPOSITORY) private readonly reportes?: ReporteRoedoresRepository,
    @Optional() @Inject(RELOJ_CERTIFICADO) private readonly ahora: () => Date = () => new Date(),
    @Optional() @Inject(REPORTE_ROEDORES_ORIGEN) private readonly origenReporte?: ReporteRoedoresOrigenPort,
  ) {}

  async ejecutar(id: string): Promise<DocumentoDetalleConEvidencias> {
    const detalle = await this.repo.obtenerDetalle(id);
    if (!detalle) {
      throw new NotFoundException(`Documento ${id} no encontrado`);
    }
    const evidencias =
      detalle.inspeccionId && this.verificarEvidencias ? await this.verificarEvidencias.ejecutar(detalle.inspeccionId) : [];
    if (detalle.tipo === 'REPORTE' && detalle.estado === 'ANULADO') {
      const reporte = await this.reportes?.buscar(detalle.id);
      return {
        ...detalle,
        evidencias,
        ...(reporte && { origenReporte: { proyectoId: reporte.proyectoId, visitaId: reporte.visitaId, incluirAura: reporte.presentacion?.aura } }),
      };
    }
    if (detalle.tipo === 'REPORTE' && ESTADOS_REPORTE_REGENERABLE.includes(detalle.estado)) {
      const correccionReporte = await this.correccionReporte(detalle.id);
      return { ...detalle, evidencias, ...(correccionReporte && { correccionReporte }) };
    }
    if (!this.certificados || !this.origenCertificado) return { ...detalle, evidencias };
    return {
      ...detalle,
      evidencias,
      certificado: detalle.tipo === 'INFORME' ? await this.certificadoDeInforme(detalle, this.certificados, this.origenCertificado) : null,
      datosCertificado: detalle.tipo === 'CERTIFICADO' ? await this.certificados.buscar(detalle.id) : null,
    };
  }

  private async correccionReporte(id: string): Promise<CorreccionReporte | null> {
    const reporte = await this.reportes?.buscar(id);
    if (!reporte) return null;
    return {
      proyectoId: reporte.proyectoId,
      visitaId: reporte.visitaId,
      fechaVisita: reporte.fechaVisita,
      informeVisita: (await this.origenReporte?.informeDeLaVisita(reporte)) ?? null,
    };
  }

  private async certificadoDeInforme(
    detalle: DocumentoDetalleLectura,
    certificados: CertificadoRepository,
    origenCertificado: CertificadoOrigenPort,
  ): Promise<CertificadoDeInforme> {
    const informe = { id: detalle.id, codigo: detalle.codigo, tipo: detalle.tipo, estado: detalle.estado, inspeccionId: detalle.inspeccionId };
    const [origen, emitido] = await Promise.all([
      detalle.inspeccionId ? origenCertificado.servicioDeInspeccion(detalle.inspeccionId) : Promise.resolve(null),
      certificados.buscarPorInforme(detalle.id),
    ]);
    const motivo = motivoNoEmitible(informe, origen, emitido);
    const vigenciaDias = origen?.servicio.vigenciaDias;
    return {
      requerido: requiereCertificado(informe, origen),
      emitible: motivo === null,
      motivoNoEmitible: motivo,
      emitido: emitido
        ? { id: emitido.documentoId, codigo: emitido.codigo, estado: emitido.estado, fechaEmision: emitido.fechaEmision, vigenteHasta: emitido.vigenteHasta }
        : null,
      // Spec §4, §7.3: quien emite ingresa las fechas; se sugieren hoy y hoy + la vigencia del servicio.
      sugerencia: motivo === null && vigenciaDias ? sugerenciaFechasCertificado(fechaHoyLima(this.ahora()), vigenciaDias) : null,
    };
  }
}
