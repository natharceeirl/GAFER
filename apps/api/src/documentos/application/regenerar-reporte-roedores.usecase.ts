import { ConflictException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import type { ReporteRoedores } from '@gafer/contracts';
import { ActorDocumento, Documento, RegeneracionNoPermitidaError } from '../domain/documento';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import {
  REPORTE_ROEDORES_ORIGEN,
  REPORTE_ROEDORES_REPOSITORY,
  ReporteRoedoresOrigenPort,
  ReporteRoedoresRepository,
} from '../domain/ports/reporte-roedores.port';
import { ContextoTransaccional } from '../domain/ports/numerador-correlativo.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { ALMACEN_VISTA_PREVIA, AlmacenVistaPreviaPort } from '../domain/ports/vista-previa.port';
import { congelarReporteRoedores, presentacionReporteRoedores } from './congelar-reporte-roedores';

export interface ReporteRegenerado {
  documento: Documento;
  /** Datos congelados que reemplazan (sin borrarlos) a los anteriores. */
  reporte: ReporteRoedores;
  anterior: ReporteRoedores;
  /** Versión agregada de los datos congelados (la primera es la de la creación). */
  version: number;
}

/**
 * Spec §4: el Administrador o el Supervisor corrige el reporte de roedores antes de aprobarlo. Si se corrigió el mapa
 * murino de la visita, el reporte se regenera: se vuelven a congelar los datos del mapa actual de la misma visita, con el
 * mismo cálculo que al crearlo, en el MISMO documento (sin anularlo, sin crear otro y sin tocar su numeración, que se
 * asigna al aprobar). Las secciones de texto no se congelan aquí: salen del informe de la visita y se corrigen allí.
 *
 * Los datos congelados son inmutables (migraciones 019 y 036): regenerar agrega una versión y conserva las anteriores.
 * La regeneración queda en el historial del documento, lo que cambia su revisión: los borradores (vista previa)
 * pedidos antes ya no se entregan, y además se borran.
 */
@Injectable()
export class RegenerarReporteRoedoresUseCase {
  private readonly logger = new Logger(RegenerarReporteRoedoresUseCase.name);

  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    @Inject(REPORTE_ROEDORES_ORIGEN) private readonly origen: ReporteRoedoresOrigenPort,
    @Inject(REPORTE_ROEDORES_REPOSITORY) private readonly reportes: ReporteRoedoresRepository,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    @Optional() @Inject(ALMACEN_VISTA_PREVIA) private readonly vistasPrevias?: AlmacenVistaPreviaPort,
  ) {}

  async ejecutar(id: string, actor: ActorDocumento): Promise<ReporteRegenerado> {
    // Validación previa sin bloquear: un rechazo responde antes de calcular el mapa.
    exigirRegenerable(await this.buscar(id));
    const anterior = await this.reportes.buscar(id);
    if (!anterior) {
      throw new ConflictException('Este reporte no tiene datos del mapa murino congelados: no se puede regenerar');
    }
    // Mismo proyecto, misma visita y misma presentación que el congelado vigente. Se arma fuera de la transacción para
    // no tener bloqueado el documento mientras se calcula el mapa.
    const { reporte } = await congelarReporteRoedores(
      this.origen,
      anterior.proyectoId,
      anterior.visitaId,
      anterior.presentacion ?? presentacionReporteRoedores(),
    );

    const { documento, version } = await this.transaccion.ejecutar(async (contexto) => {
      // Bloquea el documento: una aprobación simultánea espera, y si ganó ella, aquí se rechaza (409).
      const documento = await this.buscar(id, contexto);
      exigirRegenerable(documento);
      const version = await this.reportes.guardarVersion(id, reporte, actor, contexto);
      documento.registrarRegeneracionReporte(actor);
      await this.repo.guardar(documento, contexto);
      return { documento, version };
    });

    // Igual que al cambiar de estado: los borradores de la revisión anterior se borran. Si el almacenamiento falla, la
    // regeneración se mantiene (los borradores ya no se entregan) y el limpiador del worker los borra a las 24 horas.
    if (this.vistasPrevias) {
      try {
        await this.vistasPrevias.eliminarDeDocumento(id);
      } catch (error) {
        this.logger.warn(`No se pudieron borrar las vistas previas del documento ${id}: ${(error as Error).message}`);
      }
    }
    return { documento, reporte, anterior, version };
  }

  private async buscar(id: string, contexto?: ContextoTransaccional): Promise<Documento> {
    const documento = await this.repo.buscarPorId(id, contexto);
    if (!documento) throw new NotFoundException(`Documento ${id} no encontrado`);
    return documento;
  }
}

function exigirRegenerable(documento: Documento): void {
  try {
    documento.exigirRegeneracionReporte();
  } catch (error) {
    if (error instanceof RegeneracionNoPermitidaError) throw new ConflictException(error.message);
    throw error;
  }
}
