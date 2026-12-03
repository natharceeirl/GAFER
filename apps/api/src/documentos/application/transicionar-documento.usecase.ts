import { BadRequestException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ACTOR_SISTEMA, ActorDocumento, Documento, EstadoDocumento, MotivoObligatorioError } from '../domain/documento';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { INSPECCION_ORIGEN, InspeccionOrigenPort } from '../domain/ports/inspeccion-origen.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { SolicitarPdfDocumentoUseCase } from './solicitar-pdf-documento.usecase';

@Injectable()
export class TransicionarDocumentoUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    @Optional() private readonly solicitarPdf?: SolicitarPdfDocumentoUseCase,
    @Optional() @Inject(INSPECCION_ORIGEN) private readonly inspecciones?: InspeccionOrigenPort,
  ) {}

  private readonly logger = new Logger(TransicionarDocumentoUseCase.name);

  /** Dos transiciones simultáneas del mismo documento se serializan (la fila queda bloqueada). */
  async ejecutar(
    id: string,
    nuevoEstado: EstadoDocumento,
    actor: ActorDocumento = ACTOR_SISTEMA,
    motivo?: string | null,
  ): Promise<Documento> {
    return (await this.ejecutarConAnterior(id, nuevoEstado, actor, motivo)).documento;
  }

  /** Igual que `ejecutar`, e informa el estado previo para dejar en la auditoría el valor anterior (GAF-75). */
  async ejecutarConAnterior(
    id: string,
    nuevoEstado: EstadoDocumento,
    actor: ActorDocumento = ACTOR_SISTEMA,
    motivo?: string | null,
  ): Promise<{ documento: Documento; estadoAnterior: EstadoDocumento }> {
    let estadoAnterior: EstadoDocumento | undefined;
    const documento = await this.transaccion.ejecutar(async (contexto) => {
      const documento = await this.repo.buscarPorId(id, contexto);
      if (!documento) {
        throw new NotFoundException(`Documento ${id} no encontrado`);
      }
      estadoAnterior = documento.getEstado();
      try {
        documento.exigirTransicion(nuevoEstado, motivo);
      } catch (error) {
        if (error instanceof MotivoObligatorioError) throw new BadRequestException(error.message);
        throw error;
      }
      // GAF-48: observar el informe de una inspección la devuelve al técnico en la misma transacción. Si la
      // inspección no se puede devolver (409), el documento tampoco queda observado.
      if (nuevoEstado === 'OBSERVADO' && documento.inspeccionId && this.inspecciones) {
        await this.inspecciones.devolverParaCorreccion(documento.inspeccionId, contexto);
      }
      documento.transicionarA(nuevoEstado, actor, motivo);
      await this.repo.guardar(documento, contexto);
      return documento;
    });

    // Aprobar encola el PDF (GAF-54), ya con la aprobación confirmada. Si encolar falla, la aprobación
    // se mantiene y el error queda visible en el documento (`pdf.estado = ERROR`) para reintentar.
    if (nuevoEstado === 'APROBADO' && this.solicitarPdf) {
      try {
        await this.solicitarPdf.ejecutar(id);
      } catch (error) {
        this.logger.error(`Documento ${id} aprobado, pero su PDF no se pudo encolar: ${(error as Error).message}`);
      }
    }
    return { documento, estadoAnterior: estadoAnterior as EstadoDocumento };
  }
}
