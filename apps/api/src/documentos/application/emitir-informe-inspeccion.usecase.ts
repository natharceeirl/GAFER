import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ACTOR_SISTEMA, ActorDocumento, Documento } from '../domain/documento';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { INSPECCION_ORIGEN, InspeccionOrigenPort } from '../domain/ports/inspeccion-origen.port';
import { ContextoTransaccional } from '../domain/ports/numerador-correlativo.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { CrearDocumentoUseCase } from './crear-documento.usecase';

/**
 * Informe de una inspección cerrada en campo (GAF-47: "un documento cerrado desde la app aparece en la cola").
 * Crea el INFORME del cliente y proyecto de la inspección, vinculado a ella (así el PDF carga sus fotos y la
 * firma del cliente), y lo deja en ENVIADO_A_REVISION para el Supervisor.
 *
 * Idempotente: una inspección tiene a lo sumo un documento (índice único en `documentos.inspeccion_id`); si ya
 * lo tiene, lo devuelve sin consumir otro número.
 */
@Injectable()
export class EmitirInformeInspeccionUseCase {
  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    private readonly crear: CrearDocumentoUseCase,
    @Inject(INSPECCION_ORIGEN) private readonly inspecciones: InspeccionOrigenPort,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
  ) {}

  /** Con `contexto` trabaja dentro de esa transacción (la del cierre de la inspección); sin él, abre la suya. */
  async ejecutar(
    inspeccionId: string,
    actor: ActorDocumento = ACTOR_SISTEMA,
    contexto?: ContextoTransaccional,
  ): Promise<Documento> {
    const trabajo = async (ctx: ContextoTransaccional) => {
      const inspeccion = await this.inspecciones.buscar(inspeccionId, ctx);
      if (!inspeccion) throw new NotFoundException(`Inspección ${inspeccionId} no encontrada`);
      const existente = await this.repo.buscarPorInspeccion(inspeccionId, ctx);
      if (existente) return existente;

      return this.crear.crearEnTransaccion(
        ctx,
        { clienteId: inspeccion.clienteId, tipo: 'INFORME', actor, proyectoId: inspeccion.proyectoId, inspeccionId },
        (documento) => {
          documento.transicionarA('CERRADO', actor, `Inspección ${inspeccion.codigo} cerrada en campo`);
          documento.transicionarA('ENVIADO_A_REVISION', actor, 'Enviado a revisión al cerrar la inspección');
        },
      );
    };
    return contexto !== undefined ? trabajo(contexto) : this.transaccion.ejecutar(trabajo);
  }

  /** Puerto de Operaciones (INFORME_INSPECCION): el cierre solo necesita id y código del informe. */
  async emitirParaInspeccionCerrada(
    inspeccionId: string,
    actor: ActorDocumento | undefined,
    contexto?: ContextoTransaccional,
  ): Promise<{ id: string; codigo: string }> {
    const documento = await this.ejecutar(inspeccionId, actor ?? ACTOR_SISTEMA, contexto);
    return { id: documento.id, codigo: documento.codigo };
  }
}
