import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  MAX_FOTOS_PDF_INFORME,
  type EdicionSeleccionPdfInforme,
  type ImagenInforme,
  type SeleccionPdfInforme,
} from '@gafer/contracts';
import { CorreccionNoPermitidaError, RolSinCorreccionError } from '../domain/correccion-contenido';
import type { ActorDocumento } from '../domain/documento';
import {
  CORRECCION_CONTENIDO_REPOSITORY,
  CorreccionContenidoRepository,
  DocumentoCorregible,
} from '../domain/ports/correccion-contenido.port';
import { EVIDENCIAS_INSPECCION, EvidenciasInspeccionPort } from '../domain/ports/evidencias-inspeccion.port';
import {
  ANEXOS_INFORME,
  AnexosInformePort,
  SELECCION_PDF_REPOSITORY,
  SeleccionPdfRepository,
} from '../domain/ports/seleccion-pdf.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import {
  construirSeleccion,
  diferenciasSeleccion,
  disponiblesDe,
  exigirSeleccionPermitida,
  fotosDelPdf,
  incluidosDe,
  motivoNoSeleccionable,
  SeleccionInvalidaError,
} from '../domain/seleccion-pdf';

function conInspeccion(documento: DocumentoCorregible | null): DocumentoCorregible & { inspeccionId: string } {
  if (!documento) throw new NotFoundException('Documento no encontrado');
  if (!documento.inspeccionId) throw new NotFoundException('El documento no tiene una inspección vinculada');
  return documento as DocumentoCorregible & { inspeccionId: string };
}

/** Fotografías de la inspección, por orden de captura, con la etiqueta de la revisión ("Foto 3"). */
async function fotosDeInspeccion(evidencias: EvidenciasInspeccionPort, inspeccionId: string): Promise<ImagenInforme[]> {
  return (await evidencias.listar(inspeccionId))
    .filter((e) => e.tipo === 'PHOTO')
    .map((e, i) => ({ id: e.id, tipo: 'PHOTO', etiqueta: `Foto ${i + 1}`, capturadaEn: e.capturadaEn, pendiente: e.recibidaEn === null }));
}

/** Lo que muestra la selección del PDF: anexos por insumo, fotografías y el historial de cambios. */
@Injectable()
export class LeerSeleccionPdfUseCase {
  constructor(
    @Inject(CORRECCION_CONTENIDO_REPOSITORY) private readonly documentos: CorreccionContenidoRepository,
    @Inject(SELECCION_PDF_REPOSITORY) private readonly repo: SeleccionPdfRepository,
    @Inject(ANEXOS_INFORME) private readonly anexos: AnexosInformePort,
    @Inject(EVIDENCIAS_INSPECCION) private readonly evidencias: EvidenciasInspeccionPort,
  ) {}

  async ejecutar(id: string): Promise<EdicionSeleccionPdfInforme> {
    const documento = conInspeccion(await this.documentos.documento(id));
    const [{ seleccion, version }, anexos, fotos, cambios] = await Promise.all([
      this.repo.seleccion(id),
      this.anexos.anexosDelInforme(id, documento.inspeccionId),
      fotosDeInspeccion(this.evidencias, documento.inspeccionId),
      this.repo.historial(id),
    ]);
    const motivo = motivoNoSeleccionable(documento);
    return {
      version,
      editable: motivo === null,
      motivoNoEditable: motivo,
      incluirLicenciaSanitaria: seleccion.incluirLicenciaSanitaria,
      anexos: anexos.map((item) => ({
        insumoId: item.insumoId,
        producto: item.anexo.producto,
        registroDigesa: item.anexo.registroDigesa,
        disponibles: disponiblesDe(item),
        incluidos: incluidosDe(item, seleccion),
      })),
      fotos: {
        maximo: MAX_FOTOS_PDF_INFORME,
        personalizada: seleccion.fotos !== null,
        fotosSeleccionadas: fotosDelPdf(fotos, seleccion),
        disponibles: fotos,
      },
      cambios,
    };
  }
}

/**
 * Spec §4, §6.1, §9: antes de aprobar, el Administrador o el Supervisor elige qué anexos de la biblioteca de cada
 * insumo se adjuntan y hasta 20 fotografías (y su orden) para el PDF. Cada cambio queda en la auditoría (quién, cuándo,
 * valor anterior y nuevo, y quién autorizó si el informe aprobado se reabrió). La versión leída evita pisar a otro (409).
 */
@Injectable()
export class SeleccionarPdfInformeUseCase {
  constructor(
    @Inject(CORRECCION_CONTENIDO_REPOSITORY) private readonly documentos: CorreccionContenidoRepository,
    @Inject(SELECCION_PDF_REPOSITORY) private readonly repo: SeleccionPdfRepository,
    @Inject(ANEXOS_INFORME) private readonly anexos: AnexosInformePort,
    @Inject(EVIDENCIAS_INSPECCION) private readonly evidencias: EvidenciasInspeccionPort,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    private readonly lectura: LeerSeleccionPdfUseCase,
  ) {}

  async ejecutar(id: string, actor: ActorDocumento, solicitud: SeleccionPdfInforme): Promise<EdicionSeleccionPdfInforme> {
    await this.transaccion.ejecutar(async (contexto) => {
      const documento = conInspeccion(await this.documentos.documento(id, contexto));
      traducir(() => exigirSeleccionPermitida(documento, actor.rol));
      const { seleccion, version } = await this.repo.seleccion(id, contexto);
      if (solicitud.version !== version) {
        throw new ConflictException(
          'Otra persona cambió los anexos o las fotografías del PDF mientras usted editaba. Recargue el informe y vuelva a elegir.',
        );
      }
      const [anexos, fotos] = await Promise.all([
        this.anexos.anexosDelInforme(id, documento.inspeccionId),
        fotosDeInspeccion(this.evidencias, documento.inspeccionId),
      ]);
      const nueva = traducir(() => construirSeleccion(seleccion, solicitud, anexos, fotos));
      const cambiados = diferenciasSeleccion(seleccion, nueva, anexos, fotos);
      if (cambiados.length === 0) return;
      const siguiente = version + 1;
      await this.repo.guardar(id, { seleccion: nueva, version: siguiente }, actor, contexto);
      await this.repo.registrar(id, {
        actor,
        diferencias: cambiados,
        version: siguiente,
        estadoDocumento: documento.estado,
        autorizadoPor: await this.documentos.reaperturaVigente(id, contexto),
      }, contexto);
    });
    return this.lectura.ejecutar(id);
  }
}

function traducir<T>(accion: () => T): T {
  try {
    return accion();
  } catch (error) {
    if (error instanceof RolSinCorreccionError) throw new ForbiddenException(error.message);
    if (error instanceof CorreccionNoPermitidaError) throw new ConflictException(error.message);
    if (error instanceof SeleccionInvalidaError) throw new BadRequestException(error.message);
    throw error;
  }
}
