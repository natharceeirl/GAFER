import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  ActorDocumento,
  Documento,
  EstadoDocumento,
  EstadoPdf,
  MotivoObligatorioError,
  PdfEnCursoError,
  ReaperturaNoPermitidaError,
} from '../domain/documento';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { INSPECCION_ORIGEN, InspeccionOrigenPort } from '../domain/ports/inspeccion-origen.port';
import { MOTIVOS_MODIFICACION, MotivosModificacionPort } from '../domain/ports/motivos-modificacion.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';

/** Cómo estaba el documento antes de reabrirlo: es el `payload_anterior` de la auditoría. */
export interface EstadoAnteriorReapertura {
  estado: EstadoDocumento;
  pdf: { estado: EstadoPdf | null; version: number; sha256: string | null; storageKey: string | null };
}

export interface ResultadoReapertura {
  documento: Documento;
  anterior: EstadoAnteriorReapertura;
}

/**
 * GAF-51 (decisión C4): solo el Administrador modifica un documento aprobado, y lo hace reabriéndolo con motivo. Se
 * reutiliza el flujo de observación: el documento vuelve a OBSERVADO y, si sale de una inspección, esta vuelve al técnico
 * para que la corrija y la cierre otra vez. Si se corrige el informe en Web, se puede reaprobar directamente. El PDF
 * emitido queda archivado como versión anterior; la nueva aprobación conserva el número y emite otro PDF.
 */
@Injectable()
export class ReabrirDocumentoUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    @Optional() @Inject(INSPECCION_ORIGEN) private readonly inspecciones?: InspeccionOrigenPort,
    @Optional() @Inject(MOTIVOS_MODIFICACION) private readonly motivos?: MotivosModificacionPort,
  ) {}

  /**
   * `motivo` es el texto completo que queda en el historial; `motivoCatalogo`, el motivo predefinido elegido (spec §7.7),
   * que debe estar en el catálogo "Motivos de modificación".
   */
  async ejecutar(
    id: string,
    actor: ActorDocumento,
    motivo: string | null | undefined,
    motivoCatalogo?: string | null,
  ): Promise<ResultadoReapertura> {
    if (motivoCatalogo != null && this.motivos) {
      const vigentes = await this.motivos.listar();
      if (!vigentes.includes(motivoCatalogo.trim())) {
        throw new BadRequestException('Elija un motivo del catálogo de motivos de modificación');
      }
    }
    const inspeccionId = this.inspecciones ? (await this.repo.buscarPorId(id))?.inspeccionId : null;
    return this.transaccion.ejecutar(async (contexto) => {
      // El cierre en campo también toma primero la inspección y luego su informe.
      if (inspeccionId) await this.inspecciones?.buscar(inspeccionId, contexto);
      const documento = await this.repo.buscarPorId(id, contexto);
      if (!documento) throw new NotFoundException(`Documento ${id} no encontrado`);
      const pdf = documento.getPdf();
      const anterior: EstadoAnteriorReapertura = {
        estado: documento.getEstado(),
        pdf: { estado: pdf.estado, version: documento.getVersionPdf(), sha256: pdf.sha256, storageKey: pdf.storageKey },
      };
      // Se valida antes de tocar la inspección: si el documento no se puede reabrir, nada cambia.
      traducirErrores(() => documento.exigirReapertura(motivo));
      // Si la inspección no se puede devolver (409), la transacción se deshace y el documento sigue aprobado.
      if (documento.inspeccionId && this.inspecciones) {
        await this.inspecciones.devolverParaCorreccion(documento.inspeccionId, contexto);
      }
      documento.reabrirParaModificar(actor, motivo, motivoCatalogo);
      await this.repo.guardar(documento, contexto);
      return { documento, anterior };
    });
  }
}

function traducirErrores(accion: () => void): void {
  try {
    accion();
  } catch (error) {
    if (error instanceof MotivoObligatorioError) throw new BadRequestException(error.message);
    if (error instanceof ReaperturaNoPermitidaError || error instanceof PdfEnCursoError) throw new ConflictException(error.message);
    throw error;
  }
}
