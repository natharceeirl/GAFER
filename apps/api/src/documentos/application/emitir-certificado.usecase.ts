import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import type { CertificadoSaneamiento, EmitirCertificado } from '@gafer/contracts';
import { esModoOperacionProduccion, validarConfiguracionParaEmisionOficial } from '../../mantenimiento/domain/configuracion-sistema';
import { CONFIGURACION_REPOSITORY, ConfiguracionRepository } from '../../mantenimiento/domain/ports/configuracion.repository';
import { armarCertificado, FechasCertificadoInvalidasError, motivoNoEmitible } from '../domain/certificado-saneamiento';
import { ActorDocumento, Documento } from '../domain/documento';
import { CERTIFICADO_ORIGEN, CERTIFICADO_REPOSITORY, CertificadoOrigenPort, CertificadoRepository, RELOJ_CERTIFICADO } from '../domain/ports/certificado.port';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../domain/ports/documento.repository';
import { TRANSACCION, TransaccionPort } from '../domain/ports/transaccion.port';
import { CrearDocumentoUseCase } from './crear-documento.usecase';
import { SolicitarPdfDocumentoUseCase } from './solicitar-pdf-documento.usecase';

export { RELOJ_CERTIFICADO };

/**
 * Certificado de Saneamiento Ambiental de un INFORME aprobado cuyo servicio requiere certificado.
 *
 * Crea un documento CERTIFICADO (secuencia global) del cliente y la sede del informe y lo deja APROBADO en la misma
 * transacción: no tiene revisión propia porque su contenido sale del informe ya aprobado (decisión documentada en
 * `certificado-saneamiento.ts`). Sus transiciones quedan en el historial como en cualquier documento. Los datos se
 * congelan en la misma transacción y, ya confirmada, se encola su PDF igual que al aprobar un informe.
 *
 * El informe queda bloqueado durante la transacción: dos emisiones simultáneas se serializan y la segunda responde 409
 * (además, la base tiene un índice único por informe entre los certificados no anulados). Una regla incumplida
 * responde 409 sin consumir número.
 */
@Injectable()
export class EmitirCertificadoUseCase {
  private readonly logger = new Logger(EmitirCertificadoUseCase.name);

  constructor(
    @Inject(DOCUMENTO_REPOSITORY) private readonly repo: DocumentoRepository,
    private readonly crear: CrearDocumentoUseCase,
    @Inject(CERTIFICADO_ORIGEN) private readonly origen: CertificadoOrigenPort,
    @Inject(CERTIFICADO_REPOSITORY) private readonly certificados: CertificadoRepository,
    @Inject(TRANSACCION) private readonly transaccion: TransaccionPort,
    @Optional() private readonly solicitarPdf?: SolicitarPdfDocumentoUseCase,
    @Optional() @Inject(CONFIGURACION_REPOSITORY) private readonly configuracion?: ConfiguracionRepository,
  ) {}

  async ejecutar(informeId: string, actor: ActorDocumento, fechas: EmitirCertificado): Promise<{ documento: Documento; datos: CertificadoSaneamiento }> {
    if (this.configuracion && esModoOperacionProduccion()) {
      const errores = validarConfiguracionParaEmisionOficial(await this.configuracion.obtener());
      if (errores.length > 0) {
        throw new ConflictException(`Actualice la configuración del sistema antes de emitir certificados oficiales. ${errores.join('. ')}.`);
      }
    }
    const resultado = await this.transaccion.ejecutar(async (contexto) => {
      const informe = await this.repo.buscarPorId(informeId, contexto);
      if (!informe) throw new NotFoundException(`Documento ${informeId} no encontrado`);
      const origen = informe.inspeccionId ? await this.origen.servicioDeInspeccion(informe.inspeccionId, contexto) : null;
      const existente = await this.certificados.buscarPorInforme(informeId, contexto);
      const certificable = { id: informe.id, codigo: informe.codigo, tipo: informe.tipo, estado: informe.getEstado(), inspeccionId: informe.inspeccionId };
      const motivo = motivoNoEmitible(certificable, origen, existente);
      if (motivo) throw new ConflictException(motivo);

      // Spec §4, §7.3: las fechas de emisión y vencimiento las ingresa quien emite; se validan antes de numerar.
      let datos: CertificadoSaneamiento;
      try {
        datos = armarCertificado(certificable, origen, fechas);
      } catch (error) {
        if (error instanceof FechasCertificadoInvalidasError) throw new BadRequestException(error.message);
        throw error;
      }
      const documento = await this.crear.crearEnTransaccion(
        contexto,
        { clienteId: informe.clienteId, tipo: 'CERTIFICADO', actor, proyectoId: informe.proyectoId, inspeccionId: null },
        (doc) => {
          doc.transicionarA('CERRADO', actor, `Certificado del servicio del ${datos.fechaServicio}, emitido el ${datos.fechaEmision}, vigente hasta el ${datos.vigenteHasta}`);
          doc.transicionarA('ENVIADO_A_REVISION', actor, `Emitido sobre el informe ${informe.codigo}`);
          doc.transicionarA('APROBADO', actor, `Emitido aprobado: el informe ${informe.codigo} ya pasó la revisión`);
        },
      );
      await this.certificados.guardar(documento.id, datos, contexto);
      return { documento, datos };
    });

    // Como al aprobar (GAF-54): si encolar falla, el certificado queda emitido y el error visible para reintentar.
    if (this.solicitarPdf) {
      try {
        await this.solicitarPdf.ejecutar(resultado.documento.id);
      } catch (error) {
        this.logger.error(`Certificado ${resultado.documento.codigo} emitido, pero su PDF no se pudo encolar: ${(error as Error).message}`);
      }
    }
    return resultado;
  }
}
