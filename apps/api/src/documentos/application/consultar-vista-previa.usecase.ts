import { ConflictException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { MENSAJE_VISTA_PREVIA_SIN_RESPUESTA, type EstadoVistaPrevia } from '@gafer/contracts';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import {
  ALMACEN_VISTA_PREVIA,
  AlmacenVistaPreviaPort,
  COLA_VISTA_PREVIA,
  ColaVistaPreviaPort,
  ConsultaTrabajoVistaPrevia,
  RELOJ_VISTA_PREVIA,
} from '../domain/ports/vista-previa.port';
import {
  admiteVistaPrevia,
  claveVistaPrevia,
  MENSAJE_VISTA_PREVIA_DESACTUALIZADA,
  MENSAJE_VISTA_PREVIA_NO_EXISTE,
  motivoSinVistaPrevia,
  nombreArchivoVistaPrevia,
  revisionDocumento,
  vistaPreviaVencida,
} from '../domain/vista-previa';

export interface VistaPreviaDescargable {
  contenido: Buffer;
  nombreArchivo: string;
}

/**
 * Estado y archivo de una vista previa pedida. Solo se entrega mientras el documento sigue en revisión u observado y
 * sin cambios desde el pedido: aprobado ya existe el PDF final, y un borrador de una revisión anterior no muestra el
 * documento actual. La solicitud debe ser de ese mismo documento.
 */
@Injectable()
export class ConsultarVistaPreviaUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(COLA_VISTA_PREVIA) private readonly cola: ColaVistaPreviaPort,
    @Inject(ALMACEN_VISTA_PREVIA) private readonly almacen: AlmacenVistaPreviaPort,
    @Optional() @Inject(RELOJ_VISTA_PREVIA) private readonly ahora: () => Date = () => new Date(),
  ) {}

  async estado(id: string, solicitudId: string): Promise<EstadoVistaPrevia> {
    const trabajo = await this.vigente(id, solicitudId);
    // Con el worker caído el trabajo nunca sale de la cola: pasado el tiempo máximo se informa el fallo y la web deja
    // de esperar y ofrece intentarlo de nuevo.
    if (trabajo.estado === 'PENDIENTE' && vistaPreviaVencida(trabajo.solicitadaEn, this.ahora())) {
      return { solicitudId, estado: 'ERROR', error: MENSAJE_VISTA_PREVIA_SIN_RESPUESTA };
    }
    return { solicitudId, estado: trabajo.estado, error: trabajo.estado === 'ERROR' ? trabajo.error : null };
  }

  async pdf(id: string, solicitudId: string): Promise<VistaPreviaDescargable> {
    const trabajo = await this.vigente(id, solicitudId);
    if (trabajo.estado !== 'LISTA') throw new NotFoundException(MENSAJE_VISTA_PREVIA_NO_EXISTE);
    // La clave sale del documento y de la solicitud: una solicitud ajena nunca apunta a un archivo de este documento.
    const contenido = await this.almacen.obtener(claveVistaPrevia(id, solicitudId));
    if (!contenido) throw new NotFoundException(MENSAJE_VISTA_PREVIA_NO_EXISTE);
    const documento = await this.repo.buscarPorId(id);
    return { contenido, nombreArchivo: nombreArchivoVistaPrevia(documento?.tipo ?? 'REPORTE', documento?.codigo ?? null) };
  }

  /** La solicitud existe, es de este documento y el documento sigue en la misma revisión y admite vista previa. */
  private async vigente(id: string, solicitudId: string): Promise<ConsultaTrabajoVistaPrevia> {
    const detalle = await this.repo.obtenerDetalle(id);
    if (!detalle) throw new NotFoundException(`Documento ${id} no encontrado`);
    if (!admiteVistaPrevia(detalle.tipo, detalle.estado)) throw new ConflictException(motivoSinVistaPrevia(detalle.tipo, detalle.estado));
    const trabajo = await this.cola.consultar(solicitudId);
    if (!trabajo || trabajo.documentoId !== id) throw new NotFoundException(MENSAJE_VISTA_PREVIA_NO_EXISTE);
    if (trabajo.revision !== revisionDocumento(detalle)) throw new ConflictException(MENSAJE_VISTA_PREVIA_DESACTUALIZADA);
    return trabajo;
  }
}
