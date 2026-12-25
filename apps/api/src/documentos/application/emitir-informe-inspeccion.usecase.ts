import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ACTOR_SISTEMA, ActorDocumento, Documento } from '../domain/documento';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { INSPECCION_ORIGEN, InspeccionOrigenPort } from '../domain/ports/inspeccion-origen.port';
import { ContextoTransaccional } from '../domain/ports/numerador-correlativo.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { CrearDocumentoUseCase } from './crear-documento.usecase';

const ESTADOS_QUE_ADMITEN_DATOS_TARDIOS: ReadonlySet<string> = new Set(['CERRADO', 'ENVIADO_A_REVISION']);

/**
 * Informe de una inspección cerrada en campo (GAF-47: "un documento cerrado desde la app aparece en la cola").
 * Crea el INFORME del cliente y proyecto de la inspección, vinculado a ella (así el PDF carga sus fotos y la
 * firma del cliente), y lo deja en ENVIADO_A_REVISION para el Supervisor.
 *
 * Idempotente: una inspección tiene a lo sumo un documento (índice único en `documentos.inspeccion_id`); si ya
 * lo tiene, lo devuelve sin consumir otro número. Si ese documento estaba OBSERVADO (la inspección se devolvió al
 * técnico y este la volvió a cerrar), lo reenvía a revisión.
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
      if (existente) {
        // GAF-48: el técnico corrigió la inspección observada y la volvió a cerrar. Vuelve a la cola el MISMO
        // documento (mismo número y código), con la corrección en su historial.
        if (existente.getEstado() === 'OBSERVADO') {
          existente.transicionarA(
            'ENVIADO_A_REVISION',
            actor,
            `Reenviado a revisión tras corregir la inspección ${inspeccion.codigo}`,
          );
          await this.repo.guardar(existente, ctx);
        }
        return existente;
      }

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

  /**
   * Puerto de Operaciones (INFORME_INSPECCION): un informe cerrado o en revisión todavía refleja lo que llega de campo
   * (su contenido se lee de la inspección hasta aprobarlo). Aprobado, enviado o anulado, ya no cambia.
   */
  async admiteDatosTardios(inspeccionId: string): Promise<boolean> {
    const documento = await this.repo.buscarPorInspeccion(inspeccionId);
    return documento !== null && ESTADOS_QUE_ADMITEN_DATOS_TARDIOS.has(documento.getEstado());
  }

  /**
   * Puerto de Operaciones (INFORME_INSPECCION): el cierre solo necesita id y código del informe. El código es `null`
   * mientras el informe no se apruebe (el número se asigna al aprobar).
   */
  async emitirParaInspeccionCerrada(
    inspeccionId: string,
    actor: ActorDocumento | undefined,
    contexto?: ContextoTransaccional,
  ): Promise<{ id: string; codigo: string | null }> {
    const documento = await this.ejecutar(inspeccionId, actor ?? ACTOR_SISTEMA, contexto);
    return { id: documento.id, codigo: documento.codigo };
  }
}
