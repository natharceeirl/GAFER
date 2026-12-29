import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { esModoOperacionProduccion, validarConfiguracionParaEmisionOficial } from '../../mantenimiento/domain/configuracion-sistema';
import { CONFIGURACION_REPOSITORY, ConfiguracionRepository } from '../../mantenimiento/domain/ports/configuracion.repository';
import { ACTOR_SISTEMA, ActorDocumento, AnulacionNoPermitidaError, Documento, EstadoDocumento, MotivoObligatorioError } from '../domain/documento';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { INSPECCION_ORIGEN, InspeccionOrigenPort } from '../domain/ports/inspeccion-origen.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { SolicitarPdfDocumentoUseCase } from './solicitar-pdf-documento.usecase';
import { VerificarEvidenciasUseCase } from './verificar-evidencias.usecase';
import { mensajeEvidenciasPendientes } from '../domain/ports/evidencias-inspeccion.port';
import { NumeracionDocumento } from './numeracion-documento';
import { ALMACEN_VISTA_PREVIA, AlmacenVistaPreviaPort } from '../domain/ports/vista-previa.port';

@Injectable()
export class TransicionarDocumentoUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    private readonly numeracion: NumeracionDocumento,
    @Optional() private readonly solicitarPdf?: SolicitarPdfDocumentoUseCase,
    @Optional() @Inject(INSPECCION_ORIGEN) private readonly inspecciones?: InspeccionOrigenPort,
    @Optional() private readonly verificarEvidencias?: VerificarEvidenciasUseCase,
    @Optional() @Inject(ALMACEN_VISTA_PREVIA) private readonly vistasPrevias?: AlmacenVistaPreviaPort,
    @Optional() @Inject(CONFIGURACION_REPOSITORY) private readonly configuracion?: ConfiguracionRepository,
  ) {}

  private readonly logger = new Logger(TransicionarDocumentoUseCase.name);

  /**
   * GAF-39 + GAF-56: el PDF aprobado es inmutable, así que no se aprueba un documento cuya inspección tiene fotos o
   * firmas pendientes de llegar (409 con cuántas faltan). La comprobación consulta el almacenamiento y va antes de la
   * transacción, para no tener la fila del documento bloqueada mientras tanto.
   */
  private async exigirEvidenciasRecibidas(inspeccionId: string): Promise<void> {
    if (!this.verificarEvidencias) return;
    const pendientes = await this.verificarEvidencias.pendientes(inspeccionId);
    if (pendientes.length > 0) throw new ConflictException(mensajeEvidenciasPendientes(pendientes));
  }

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
    if (nuevoEstado === 'ANULADO' && actor.rol !== 'ADMINISTRADOR' && actor.rol !== 'SUPERVISOR') {
      throw new ForbiddenException('Solo el Administrador o el Supervisor puede anular un documento');
    }
    if (nuevoEstado === 'APROBADO' && this.configuracion && esModoOperacionProduccion()) {
      const errores = validarConfiguracionParaEmisionOficial(await this.configuracion.obtener());
      if (errores.length > 0) {
        throw new ConflictException(`Actualice la configuración del sistema antes de aprobar documentos oficiales. ${errores.join('. ')}.`);
      }
    }
    const consultaInspeccion = (nuevoEstado === 'APROBADO' && (this.inspecciones || this.verificarEvidencias))
      || (nuevoEstado === 'OBSERVADO' && this.inspecciones);
    const inspeccionId = consultaInspeccion ? (await this.repo.buscarPorId(id))?.inspeccionId : null;
    if (nuevoEstado === 'APROBADO' && inspeccionId) await this.exigirEvidenciasRecibidas(inspeccionId);
    let estadoAnterior: EstadoDocumento | undefined;
    const documento = await this.transaccion.ejecutar(async (contexto) => {
      // Mismo orden de bloqueo que el cierre en campo: primero la inspección y luego su informe.
      const inspeccion = inspeccionId ? await this.inspecciones?.buscar(inspeccionId, contexto) : null;
      const documento = await this.repo.buscarPorId(id, contexto);
      if (!documento) {
        throw new NotFoundException(`Documento ${id} no encontrado`);
      }
      estadoAnterior = documento.getEstado();
      try {
        documento.exigirTransicion(nuevoEstado, motivo);
      } catch (error) {
        if (error instanceof MotivoObligatorioError) throw new BadRequestException(error.message);
        if (error instanceof AnulacionNoPermitidaError) throw new ConflictException(error.message);
        throw error;
      }
      if (nuevoEstado === 'APROBADO' && estadoAnterior === 'OBSERVADO'
        && actor.rol !== 'ADMINISTRADOR' && actor.rol !== 'SUPERVISOR') {
        throw new ForbiddenException('Solo el Administrador o el Supervisor puede aprobar un informe observado');
      }
      // GAF-48: observar el informe de una inspección la devuelve al técnico en la misma transacción. Si la
      // inspección no se puede devolver (409), el documento tampoco queda observado.
      // Si ya estaba devuelta (el documento volvió a revisión sin que el técnico cerrara), no hay nada que devolver.
      if (nuevoEstado === 'OBSERVADO' && documento.inspeccionId && this.inspecciones && inspeccion?.estado !== 'OBSERVADO') {
        await this.inspecciones.devolverParaCorreccion(documento.inspeccionId, contexto);
      }
      // Si la corrección se completó en Web, la inspección vuelve a quedar cerrada sin cambiar el snapshot de campo. Vale
      // también en la primera aprobación (aún sin número): si quedara observada, el informe no se podría reabrir después.
      if (nuevoEstado === 'APROBADO' && documento.tipo === 'INFORME' && inspeccion?.estado === 'OBSERVADO') {
        await this.inspecciones?.cerrarTrasCorreccionWeb(inspeccion.id, { actorId: actor.id, documentoId: id }, contexto);
      }
      // Spec §2/§9: el número se asigna al aprobar, en la misma transacción que el cambio de estado (si algo falla, el
      // número vuelve al contador). Va después de todas las validaciones: un rechazo no consume correlativo. Un documento
      // reabierto y vuelto a aprobar conserva el número que ya tenía.
      if (nuevoEstado === 'APROBADO') await this.numeracion.asignarSiFalta(documento, contexto);
      documento.transicionarA(nuevoEstado, actor, motivo);
      await this.repo.guardar(documento, contexto);
      return documento;
    });

    // Los borradores (vista previa) quedan ligados a la revisión en que se pidieron: tras cualquier transición ya no se
    // entregan, así que se borran. Aprobado, el documento tiene su PDF final. Si el almacenamiento falla, el cambio de
    // estado se mantiene y el limpiador del worker los borra a las 24 horas.
    if (this.vistasPrevias) {
      try {
        await this.vistasPrevias.eliminarDeDocumento(id);
      } catch (error) {
        this.logger.warn(`No se pudieron borrar las vistas previas del documento ${id}: ${(error as Error).message}`);
      }
    }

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
