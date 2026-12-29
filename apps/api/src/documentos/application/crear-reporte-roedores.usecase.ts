import { ConflictException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ReporteRoedores } from '@gafer/contracts';
import { ActorDocumento, Documento } from '../domain/documento';
import {
  REPORTE_ROEDORES_ORIGEN,
  REPORTE_ROEDORES_REPOSITORY,
  ReporteRoedoresOrigenPort,
  ReporteRoedoresRepository,
} from '../domain/ports/reporte-roedores.port';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { congelarReporteRoedores, presentacionReporteRoedores } from './congelar-reporte-roedores';

/** `codigo` del 409 cuando la visita ya tiene un reporte vigente; `documentoId` dice cuál es. */
export const CODIGO_REPORTE_YA_EXISTE = 'REPORTE_YA_EXISTE';

/**
 * Reporte de Inspección de Roedores de un proyecto (GAF-63). Es un documento REPORTE con el mismo ciclo que el
 * informe: queda en revisión, al aprobarlo se encola su PDF (worker) y una vez emitido es inmutable.
 *
 * Los datos del mapa se congelan AL CREARLO, en la misma transacción que el documento: lo que revisa el Supervisor es
 * exactamente lo que irá al PDF, y corregir después una visita del mapa no altera este reporte por sí solo: para
 * reflejarlo, antes de aprobarlo se regenera (`RegenerarReporteRoedoresUseCase`, spec §4) con el mismo cálculo.
 */
@Injectable()
export class CrearReporteRoedoresUseCase {
  constructor(
    private readonly crear: CrearDocumentoUseCase,
    @Inject(REPORTE_ROEDORES_ORIGEN) private readonly origen: ReporteRoedoresOrigenPort,
    @Inject(REPORTE_ROEDORES_REPOSITORY) private readonly reportes: ReporteRoedoresRepository,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
  ) {}

  /**
   * GAF-102: el reporte dibuja la leyenda de GAFER (tipo de dispositivo y estado en la visita) y, salvo que se pida
   * `incluirAura: false`, también el aura. La elección queda congelada con los datos.
   * Una visita tiene un solo reporte vigente (H-008): 409 si ya existe; uno anulado se puede reemplazar.
   */
  async ejecutar(
    proyectoId: string,
    visitaId: string | undefined,
    actor: ActorDocumento,
    opciones: { incluirAura?: boolean } = {},
  ): Promise<{ documento: Documento; reporte: ReporteRoedores }> {
    // Se arma antes de abrir la transacción: si el mapa no tiene datos no se consume número.
    const { clienteId, reporte } = await congelarReporteRoedores(
      this.origen,
      proyectoId,
      visitaId,
      presentacionReporteRoedores(opciones.incluirAura),
    );
    const documento = await this.transaccion.ejecutar(async (contexto) => {
      const existente = await this.reportes.buscarVigenteDeLaVisita(reporte.visitaId, contexto);
      if (existente) {
        throw new ConflictException({
          statusCode: HttpStatus.CONFLICT,
          error: 'Conflict',
          codigo: CODIGO_REPORTE_YA_EXISTE,
          documentoId: existente,
          message:
            `Ya existe un reporte de roedores de la visita del ${reporte.fechaVisita.split('-').reverse().join('/')}. ` +
            'Ábralo en Documentos o anúlelo antes de generar otro.',
        });
      }
      const creado = await this.crear.crearEnTransaccion(
        contexto,
        { clienteId, tipo: 'REPORTE', actor, proyectoId, inspeccionId: null },
        (doc) => {
          doc.transicionarA('CERRADO', actor, `Datos del mapa murino congelados al cierre de la visita del ${reporte.fechaVisita}`);
          doc.transicionarA('ENVIADO_A_REVISION', actor, `Reporte de roedores de la visita del ${reporte.fechaVisita} enviado a revisión`);
        },
      );
      await this.reportes.guardar(creado.id, reporte, contexto);
      return creado;
    });
    return { documento, reporte };
  }
}
