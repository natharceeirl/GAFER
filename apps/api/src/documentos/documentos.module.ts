import { Module } from '@nestjs/common';
import { DocumentosController } from './infrastructure/documentos.controller';
import { CrearDocumentoUseCase } from './application/crear-documento.usecase';
import { NumeracionDocumento } from './application/numeracion-documento';
import { TransicionarDocumentoUseCase } from './application/transicionar-documento.usecase';
import { ListarDocumentosUseCase } from './application/listar-documentos.usecase';
import { ObtenerDocumentoUseCase } from './application/obtener-documento.usecase';
import { DOCUMENTO_REPOSITORY } from './domain/ports/documento.repository';
import { NUMERADOR_CORRELATIVO } from './domain/ports/numerador-correlativo.port';
import { TRANSACCION } from './domain/ports/transaccion.port';
import { CLIENTE_CODIGO } from './domain/ports/cliente-codigo.port';
import { KyselyDocumentoRepository } from './infrastructure/adapters/kysely-documento.repository';
import { KyselyNumeradorCorrelativo } from './infrastructure/adapters/kysely-numerador-correlativo';
import { KyselyTransaccion } from './infrastructure/adapters/kysely-transaccion';
import { SolicitarPdfDocumentoUseCase } from './application/solicitar-pdf-documento.usecase';
import { ObtenerPdfDocumentoUseCase } from './application/obtener-pdf-documento.usecase';
import { ALMACEN_PDF, COLA_PDF, DOCUMENTO_PDF_DATOS, LECTOR_ANEXOS } from './domain/ports/pdf.ports';
import { KyselyDocumentoPdfDatos } from './infrastructure/adapters/kysely-documento-pdf-datos';
import { AlmacenPdfS3 } from './infrastructure/adapters/almacen-pdf-s3';
import { LectorAnexosS3 } from './infrastructure/adapters/lector-anexos-s3';
import { ColaPdfBullmq } from './infrastructure/adapters/cola-pdf-bullmq';
import { KyselyClienteCodigo } from './infrastructure/adapters/kysely-cliente-codigo';
import { EmitirInformeInspeccionUseCase } from './application/emitir-informe-inspeccion.usecase';
import { INSPECCION_ORIGEN } from './domain/ports/inspeccion-origen.port';
import { KyselyInspeccionOrigen } from './infrastructure/adapters/kysely-inspeccion-origen';
import { ConsultarObservacionesInspeccionUseCase } from './application/consultar-observaciones-inspeccion.usecase';
import { ReabrirDocumentoUseCase } from './application/reabrir-documento.usecase';
import { MOTIVOS_MODIFICACION } from './domain/ports/motivos-modificacion.port';
import { KyselyMotivosModificacion } from './infrastructure/adapters/kysely-motivos-modificacion';
import { ObtenerPdfVersionDocumentoUseCase } from './application/obtener-pdf-version-documento.usecase';
import { CrearReporteRoedoresUseCase } from './application/crear-reporte-roedores.usecase';
import { REPORTE_ROEDORES_ORIGEN, REPORTE_ROEDORES_REPOSITORY } from './domain/ports/reporte-roedores.port';
import { KyselyReporteRoedoresRepository, MapaMurinoReporteRoedoresOrigen } from './infrastructure/adapters/kysely-reporte-roedores';
import { RegenerarReporteRoedoresController, ReportesRoedoresController } from './infrastructure/reportes-roedores.controller';
import { RegenerarReporteRoedoresUseCase } from './application/regenerar-reporte-roedores.usecase';
import { MapaMurinoModule } from '../mapa-murino/mapa-murino.module';
import { CONFIGURACION_REPOSITORY } from '../mantenimiento/domain/ports/configuracion.repository';
import { KyselyConfiguracionRepository } from '../mantenimiento/infrastructure/adapters/kysely-configuracion.repository';
import { VerificarEvidenciasUseCase } from './application/verificar-evidencias.usecase';
import { EVIDENCIAS_INSPECCION } from './domain/ports/evidencias-inspeccion.port';
import { KyselyEvidenciasInspeccion } from './infrastructure/adapters/kysely-evidencias-inspeccion';
import { EmitirCertificadoUseCase } from './application/emitir-certificado.usecase';
import { CERTIFICADO_ORIGEN, CERTIFICADO_REPOSITORY } from './domain/ports/certificado.port';
import { KyselyCertificadoOrigen, KyselyCertificadoRepository } from './infrastructure/adapters/kysely-certificado';
import { CertificadosController } from './infrastructure/certificados.controller';
import { ContenidoInformeController } from './infrastructure/contenido-informe.controller';
import { LeerContenidoInformeUseCase } from './application/leer-contenido-informe.usecase';
import { DATOS_CONTENIDO_INFORME } from './domain/ports/contenido-informe.port';
import { BASE_CONTENIDO_INFORME, CORRECCION_CONTENIDO_REPOSITORY } from './domain/ports/correccion-contenido.port';
import { KyselyCorreccionContenido } from './infrastructure/adapters/kysely-correccion-contenido';
import { VERIFICADOR_CLAVE_SUPERVISOR } from './domain/ports/verificador-clave-supervisor.port';
import { KyselyVerificadorClaveSupervisor } from './infrastructure/adapters/kysely-verificador-clave-supervisor';
import { KyselyLimiteConfirmacionClave } from './infrastructure/adapters/kysely-limite-confirmacion-clave';
import { LIMITE_CONFIRMACION_CLAVE } from './domain/ports/limite-confirmacion-clave.port';
import { CorreccionContenidoController } from './infrastructure/correccion-contenido.controller';
import { CorregirContenidoInformeUseCase, LeerEdicionContenidoUseCase } from './application/corregir-contenido-informe.usecase';
import { ANEXOS_INFORME, SELECCION_PDF_REPOSITORY } from './domain/ports/seleccion-pdf.port';
import { KyselySeleccionPdf } from './infrastructure/adapters/kysely-seleccion-pdf';
import { SeleccionPdfController } from './infrastructure/seleccion-pdf.controller';
import { LeerSeleccionPdfUseCase, SeleccionarPdfInformeUseCase } from './application/seleccionar-pdf-informe.usecase';
import { VistaPreviaController } from './infrastructure/vista-previa.controller';
import { SolicitarVistaPreviaUseCase } from './application/solicitar-vista-previa.usecase';
import { ConsultarVistaPreviaUseCase } from './application/consultar-vista-previa.usecase';
import { ALMACEN_VISTA_PREVIA, COLA_VISTA_PREVIA } from './domain/ports/vista-previa.port';
import { ColaVistaPreviaBullmq } from './infrastructure/adapters/cola-vista-previa-bullmq';
import { AlmacenVistaPreviaS3 } from './infrastructure/adapters/almacen-vista-previa-s3';

@Module({
  // GAF-63: el Reporte de Inspección de Roedores toma los datos del mapa murino.
  imports: [MapaMurinoModule],
  controllers: [DocumentosController, ReportesRoedoresController, RegenerarReporteRoedoresController, CertificadosController, ContenidoInformeController, CorreccionContenidoController, SeleccionPdfController, VistaPreviaController],
  providers: [
    CrearDocumentoUseCase,
    // Spec §2: asigna el número correlativo al aprobar (en la transacción de la aprobación).
    NumeracionDocumento,
    TransicionarDocumentoUseCase,
    ListarDocumentosUseCase,
    ObtenerDocumentoUseCase,
    SolicitarPdfDocumentoUseCase,
    ObtenerPdfDocumentoUseCase,
    EmitirInformeInspeccionUseCase,
    ConsultarObservacionesInspeccionUseCase,
    ReabrirDocumentoUseCase,
    // Spec §7.7: la reapertura elige un motivo del catálogo "Motivos de modificación".
    { provide: MOTIVOS_MODIFICACION, useClass: KyselyMotivosModificacion },
    // ONB-01: permite validar configuración real antes de aprobar/emitir en modo producción sin arrastrar AuthModule al worker.
    { provide: CONFIGURACION_REPOSITORY, useClass: KyselyConfiguracionRepository },
    ObtenerPdfVersionDocumentoUseCase,
    CrearReporteRoedoresUseCase,
    // Spec §4: regenerar el reporte (antes de aprobarlo) con el mapa murino actual, sin anularlo.
    RegenerarReporteRoedoresUseCase,
    { provide: REPORTE_ROEDORES_ORIGEN, useClass: MapaMurinoReporteRoedoresOrigen },
    { provide: REPORTE_ROEDORES_REPOSITORY, useClass: KyselyReporteRoedoresRepository },
    // Certificado de Saneamiento Ambiental: se emite sobre un informe aprobado; sus datos quedan congelados (023).
    EmitirCertificadoUseCase,
    { provide: CERTIFICADO_ORIGEN, useClass: KyselyCertificadoOrigen },
    { provide: CERTIFICADO_REPOSITORY, useClass: KyselyCertificadoRepository },
    // GAF-39: fotos y firmas pendientes de llegar (detalle del documento y bloqueo de la aprobación).
    VerificarEvidenciasUseCase,
    { provide: EVIDENCIAS_INSPECCION, useClass: KyselyEvidenciasInspeccion },
    { provide: INSPECCION_ORIGEN, useClass: KyselyInspeccionOrigen },
    { provide: DOCUMENTO_PDF_DATOS, useClass: KyselyDocumentoPdfDatos },
    { provide: DATOS_CONTENIDO_INFORME, useExisting: DOCUMENTO_PDF_DATOS },
    LeerContenidoInformeUseCase,
    // Spec §4: el Administrador o el Supervisor corrige el contenido antes de aprobar; el PDF imprime la corrección.
    { provide: BASE_CONTENIDO_INFORME, useExisting: DOCUMENTO_PDF_DATOS },
    { provide: CORRECCION_CONTENIDO_REPOSITORY, useClass: KyselyCorreccionContenido },
    { provide: VERIFICADOR_CLAVE_SUPERVISOR, useClass: KyselyVerificadorClaveSupervisor },
    { provide: LIMITE_CONFIRMACION_CLAVE, useClass: KyselyLimiteConfirmacionClave },
    LeerEdicionContenidoUseCase,
    CorregirContenidoInformeUseCase,
    // Spec §4, §6.1, §9: el Administrador o el Supervisor elige los anexos y las fotografías del PDF antes de aprobar.
    { provide: ANEXOS_INFORME, useExisting: DOCUMENTO_PDF_DATOS },
    { provide: SELECCION_PDF_REPOSITORY, useClass: KyselySeleccionPdf },
    LeerSeleccionPdfUseCase,
    SeleccionarPdfInformeUseCase,
    { provide: ALMACEN_PDF, useClass: AlmacenPdfS3 },
    { provide: LECTOR_ANEXOS, useClass: LectorAnexosS3 },
    { provide: COLA_PDF, useClass: ColaPdfBullmq },
    // Spec §8.3: vista previa (borrador) del PDF de un reporte en revisión. La dibuja el worker en su propia cola; los
    // archivos van a `vistas-previas/` y nunca tocan el PDF final. El almacén se exporta: el worker los limpia.
    SolicitarVistaPreviaUseCase,
    ConsultarVistaPreviaUseCase,
    { provide: COLA_VISTA_PREVIA, useClass: ColaVistaPreviaBullmq },
    { provide: ALMACEN_VISTA_PREVIA, useClass: AlmacenVistaPreviaS3 },
    { provide: DOCUMENTO_REPOSITORY, useClass: KyselyDocumentoRepository },
    { provide: NUMERADOR_CORRELATIVO, useClass: KyselyNumeradorCorrelativo },
    { provide: TRANSACCION, useClass: KyselyTransaccion },
    { provide: CLIENTE_CODIGO, useClass: KyselyClienteCodigo },
  ],
  exports: [
    CrearDocumentoUseCase,
    TransicionarDocumentoUseCase,
    ListarDocumentosUseCase,
    ObtenerDocumentoUseCase,
    // Operaciones emite el informe al cerrar una inspección, en la transacción del cierre.
    EmitirInformeInspeccionUseCase,
    // Operaciones muestra al técnico por qué se observó el informe de su inspección (GAF-48).
    ConsultarObservacionesInspeccionUseCase,
    // El worker arma su propio caso de uso de generación con estos puertos (apps/worker).
    DOCUMENTO_REPOSITORY,
    TRANSACCION,
    DOCUMENTO_PDF_DATOS,
    ALMACEN_PDF,
    // El worker une al PDF los anexos de los insumos consumidos (GAF-50).
    LECTOR_ANEXOS,
    // El worker dibuja las vistas previas (borrador) y limpia las de más de 24 horas.
    ALMACEN_VISTA_PREVIA,
  ],
})
export class DocumentosModule {}
