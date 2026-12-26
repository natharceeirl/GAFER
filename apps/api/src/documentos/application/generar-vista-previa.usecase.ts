import { Inject, Injectable, Optional } from '@nestjs/common';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort, PdfRendererPort } from '../domain/ports/pdf.ports';
import {
  ALMACEN_VISTA_PREVIA,
  AlmacenVistaPreviaPort,
  PDF_RENDERER_VISTA_PREVIA,
  RELOJ_VISTA_PREVIA,
  TrabajoVistaPreviaPdf,
} from '../domain/ports/vista-previa.port';
import {
  admiteVistaPrevia,
  claveVistaPrevia,
  MENSAJE_VISTA_PREVIA_DESACTUALIZADA,
  motivoSinVistaPrevia,
  revisionDocumento,
  vistaPreviaVencida,
} from '../domain/vista-previa';

/**
 * Lo ejecuta `apps/worker` al sacar un trabajo de la cola de vistas previas. Usa el mismo cargador de datos que el PDF
 * final (`DocumentoPdfDatosPort`) y un renderizador que agrega la marca "BORRADOR". Solo lee el documento: no lo
 * guarda, no calcula la huella SHA-256, no crea versión y no toca la clave del PDF emitido.
 */
@Injectable()
export class GenerarVistaPreviaUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(DOCUMENTO_PDF_DATOS) private readonly datos: DocumentoPdfDatosPort,
    @Inject(PDF_RENDERER_VISTA_PREVIA) private readonly renderer: PdfRendererPort,
    @Inject(ALMACEN_VISTA_PREVIA) private readonly almacen: AlmacenVistaPreviaPort,
    @Optional() @Inject(RELOJ_VISTA_PREVIA) private readonly ahora: () => Date = () => new Date(),
  ) {}

  async ejecutar({ documentoId, solicitudId, revision, solicitadaEn }: TrabajoVistaPreviaPdf): Promise<void> {
    // Nadie la espera ya: la web la dio por fallida y ofrece pedir otra.
    if (vistaPreviaVencida(solicitadaEn, this.ahora())) throw new Error(`La vista previa ${solicitudId} venció antes de dibujarse`);
    const detalle = await this.repo.obtenerDetalle(documentoId);
    if (!detalle) throw new Error(`Documento ${documentoId} no encontrado`);
    // Pudo aprobarse (u observarse, o reabrirse) mientras el trabajo esperaba en la cola.
    if (!admiteVistaPrevia(detalle.tipo, detalle.estado)) throw new Error(motivoSinVistaPrevia(detalle.tipo, detalle.estado));
    if (revisionDocumento(detalle) !== revision) throw new Error(MENSAJE_VISTA_PREVIA_DESACTUALIZADA);

    const datos = await this.datos.cargar(documentoId);
    if (!datos) throw new Error(`Documento ${documentoId}: no se encontraron los datos para armar la vista previa`);
    // Aún no está aprobado: un reporte reabierto no debe mostrar a quien lo aprobó antes ("Pendiente de aprobación").
    const contenido = await this.renderer.renderizar({ ...datos, aprobacion: null });
    await this.almacen.guardar(claveVistaPrevia(documentoId, solicitudId), contenido);
  }
}
