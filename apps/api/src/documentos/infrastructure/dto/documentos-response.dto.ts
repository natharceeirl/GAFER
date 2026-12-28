import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EstadoDocumentoSchema, TipoDocumentoSchema } from '@gafer/contracts';

const ESTADOS = EstadoDocumentoSchema.options;
const TIPOS = [...TipoDocumentoSchema.options, 'CERTIFICADO'];

export class DocumentoCreadoResponseDto {
  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({
    example: null,
    nullable: true,
    type: String,
    description: 'TIPO-CLIENTE-N°-AÑO; el año es solo una etiqueta. `null` hasta que el documento se aprueba (spec §2)',
  })
  codigo!: string | null;

  @ApiProperty({ enum: TIPOS, example: 'INFORME' })
  tipo!: string;

  @ApiProperty({
    example: null,
    nullable: true,
    type: Number,
    description: 'Correlativo por cliente y tipo; nunca se reinicia por año. Se asigna al aprobar: `null` antes',
  })
  numeroCorrelativo!: number | null;

  @ApiProperty({ enum: ESTADOS, example: 'BORRADOR' })
  estado!: string;
}

export class DocumentoTransicionadoResponseDto {
  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ enum: ESTADOS, example: 'APROBADO' })
  estado!: string;

  @ApiProperty({
    example: 'INFORME-KAPPA-014-2026',
    nullable: true,
    type: String,
    description: 'Código del documento: se asigna al aprobar (spec §2) y se conserva si se reabre y se vuelve a aprobar',
  })
  codigo!: string | null;

  @ApiProperty({ example: 14, nullable: true, type: Number, description: 'Correlativo asignado al aprobar; `null` antes' })
  numeroCorrelativo!: number | null;
}

export class DocumentoResumenResponseDto {
  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({
    example: 'INFORME-KAPPA-014-2026',
    nullable: true,
    type: String,
    description: '`null` mientras el documento no se aprueba: el número se asigna al aprobar (spec §2)',
  })
  codigo!: string | null;

  @ApiProperty({ example: 'a1111111-1111-4111-8111-111111111111' })
  clienteId!: string;

  @ApiProperty({ example: 'Kappa Renovación S.A.', description: 'Razón social del cliente' })
  cliente!: string;

  @ApiProperty({ example: 'PLANTA', nullable: true, type: String, description: 'Sede o proyecto, si el documento tiene uno' })
  proyecto!: string | null;

  @ApiProperty({
    example: 'c1111111-1111-4111-8111-111111111111',
    nullable: true,
    type: String,
    description: 'Inspección de campo de la que sale el documento (fotos y firma del PDF), si tiene una',
  })
  inspeccionId!: string | null;

  @ApiProperty({ enum: TIPOS, example: 'INFORME' })
  tipo!: string;

  @ApiProperty({ example: 14, nullable: true, type: Number, description: 'Se asigna al aprobar; `null` antes' })
  numeroCorrelativo!: number | null;

  @ApiProperty({ enum: ESTADOS, example: 'ENVIADO_A_REVISION' })
  estado!: string;

  @ApiProperty({ example: '2026-11-24', description: 'AAAA-MM-DD, hora de Lima' })
  fecha!: string;

  @ApiProperty({
    enum: ['PENDIENTE', 'GENERANDO', 'GENERADO', 'ERROR'],
    nullable: true,
    example: 'GENERADO',
    description: 'Estado de la generación del PDF; nulo si nadie lo ha pedido',
  })
  pdfEstado!: string | null;
}

export class TransicionDocumentoResponseDto {
  @ApiPropertyOptional({ enum: ESTADOS, nullable: true, example: 'BORRADOR', description: 'Nulo en la creación del documento' })
  estadoAnterior!: string | null;

  @ApiProperty({ enum: ESTADOS, example: 'CERRADO' })
  estadoNuevo!: string;

  @ApiProperty({ example: 'c1111111-1111-4111-8111-111111111111', nullable: true, type: String })
  actorId!: string | null;

  @ApiProperty({ example: 'SUP.UNO' })
  actorUsuario!: string;

  @ApiProperty({ example: 'SUPERVISOR' })
  actorRol!: string;

  @ApiProperty({ example: 'Documento listo para revisión', nullable: true, type: String })
  motivo!: string | null;

  @ApiProperty({ example: '2026-11-24T15:00:00.000Z' })
  fecha!: string;
}

export class PdfDocumentoResponseDto {
  @ApiProperty({
    enum: ['PENDIENTE', 'GENERANDO', 'GENERADO', 'ERROR'],
    nullable: true,
    type: String,
    example: 'GENERADO',
    description: 'Estado de la generación asíncrona del PDF; nulo si nadie lo ha pedido',
  })
  estado!: string | null;

  @ApiProperty({ nullable: true, type: String, example: '2026-11-24T15:00:00.000Z', description: 'Última generación correcta' })
  generadoAt!: string | null;

  @ApiProperty({ nullable: true, type: String, example: null, description: 'Motivo del último fallo; visible hasta que un reintento termine bien' })
  error!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    description: 'Huella SHA-256 (hex) del PDF emitido; nulo hasta que se genere. El PDF aprobado no se regenera.',
  })
  sha256!: string | null;

  @ApiProperty({ example: 1, description: 'Versión del PDF vigente: sube cada vez que el Administrador reabre el documento con un PDF emitido (GAF-51)' })
  version!: number;
}

export class ActorResumenResponseDto {
  @ApiProperty({ example: 'SUP.UNO' })
  usuario!: string;

  @ApiProperty({ example: 'SUPERVISOR' })
  rol!: string;
}

export class VersionPdfResponseDto {
  @ApiProperty({ example: 1 })
  version!: number;

  @ApiProperty({ example: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08', description: 'Huella SHA-256 original' })
  sha256!: string;

  @ApiProperty({ nullable: true, type: String, example: '2026-11-24T15:00:00.000Z' })
  generadoAt!: string | null;

  @ApiProperty({ type: ActorResumenResponseDto, nullable: true, description: 'Quién aprobó esa versión' })
  aprobadoPor!: ActorResumenResponseDto | null;

  @ApiProperty({ type: ActorResumenResponseDto, description: 'Administrador que reabrió el documento' })
  reemplazadoPor!: ActorResumenResponseDto;

  @ApiProperty({ example: 'El cliente reporta un error en el lote del cebo' })
  motivo!: string;

  @ApiProperty({ example: '2026-11-25T10:00:00.000Z' })
  reemplazadoAt!: string;
}

export class DocumentoReabiertoResponseDto {
  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ enum: ESTADOS, example: 'OBSERVADO' })
  estado!: string;

  @ApiProperty({ example: 2, description: 'Versión que tendrá el PDF de la próxima aprobación' })
  versionPdf!: number;
}

export class PdfSolicitadoResponseDto {
  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111' })
  id!: string;

  @ApiProperty({ enum: ['PENDIENTE'], example: 'PENDIENTE' })
  pdfEstado!: string;
}

/** GAF-39: foto o firma de la inspección del documento y si su archivo ya llegó al servidor. */
export class EvidenciaDocumentoResponseDto {
  @ApiProperty({ example: 'f1111111-1111-4111-8111-111111111111', description: 'fileId generado en el teléfono' })
  id!: string;

  @ApiProperty({ enum: ['PHOTO', 'SIGNATURE', 'PLAN'], example: 'PHOTO' })
  tipo!: 'PHOTO' | 'SIGNATURE' | 'PLAN';

  @ApiProperty({ example: 'inspections/INS_a1111111-1111-4111-8111-111111111111/photos/PH_f1.jpg' })
  storageKey!: string;

  @ApiProperty({ example: '2026-11-30T14:05:00.000Z', description: 'Captura en el teléfono' })
  capturadaEn!: string;

  @ApiProperty({
    enum: ['PENDIENTE', 'RECIBIDA'],
    example: 'PENDIENTE',
    description: 'PENDIENTE: la sincronización la registró pero el archivo aún no está en el almacenamiento',
  })
  estado!: 'PENDIENTE' | 'RECIBIDA';

  @ApiProperty({ nullable: true, type: String, example: null, description: 'Cuándo comprobó el servidor que el archivo existe' })
  recibidaEn!: string | null;
}

/** Certificado ya emitido para un informe. */
export class CertificadoEmitidoResumenResponseDto {
  @ApiProperty({ example: 'e1111111-1111-4111-8111-111111111111', description: 'Id del documento CERTIFICADO' })
  id!: string;

  @ApiProperty({ example: 'CERTIFICADO-007-2026' })
  codigo!: string;

  @ApiProperty({ enum: ESTADOS, example: 'APROBADO' })
  estado!: string;

  @ApiProperty({ example: '2026-11-22' })
  fechaEmision!: string;

  @ApiProperty({ example: '2027-02-18', description: 'Fecha de vencimiento ingresada al emitir (antes de 029: fecha del servicio + vigencia)' })
  vigenteHasta!: string;
}

/** Fechas sugeridas para emitir el certificado (Spec §4, §7.3). */
export class SugerenciaFechasCertificadoResponseDto {
  @ApiProperty({ example: '2026-11-22', description: 'Hoy (hora de Lima)' })
  fechaEmision!: string;

  @ApiProperty({ example: '2027-02-20', description: 'Hoy + vigencia en días del servicio contratado' })
  vigenteHasta!: string;
}

/** Certificado de Saneamiento Ambiental de un INFORME. */
export class CertificadoDeInformeResponseDto {
  @ApiProperty({ example: true, description: 'El servicio inspeccionado requiere certificado' })
  requerido!: boolean;

  @ApiProperty({ example: true, description: 'Hoy se puede emitir: informe aprobado, servicio con vigencia y sin certificado previo' })
  emitible!: boolean;

  @ApiProperty({ nullable: true, type: String, example: null, description: 'Por qué no se puede emitir; nulo si se puede' })
  motivoNoEmitible!: string | null;

  @ApiProperty({ nullable: true, type: CertificadoEmitidoResumenResponseDto, description: 'El certificado emitido para este informe, si existe' })
  emitido!: CertificadoEmitidoResumenResponseDto | null;

  @ApiPropertyOptional({ nullable: true, type: SugerenciaFechasCertificadoResponseDto, description: 'Fechas sugeridas para emitir; nulo si no es emitible' })
  sugerencia?: SugerenciaFechasCertificadoResponseDto | null;
}

export class DocumentoDetalleResponseDto extends DocumentoResumenResponseDto {
  @ApiPropertyOptional({
    nullable: true,
    type: CertificadoDeInformeResponseDto,
    description: 'Solo en un INFORME: si su servicio requiere certificado, si se puede emitir y el emitido. Nulo en otros tipos',
  })
  certificado?: CertificadoDeInformeResponseDto | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Object,
    description:
      'Solo en un CERTIFICADO: datos congelados al emitirlo (informe, inspección, servicios, fecha del servicio, vigencia, ' +
      'productos con registro DIGESA y área tratada). Nulo en otros tipos',
  })
  datosCertificado?: Record<string, unknown> | null;

  @ApiPropertyOptional({
    description: 'Sede y visita de un reporte de roedores anulado, para crear otro del mismo período',
    example: { proyectoId: 'b1111111-1111-4111-8111-111111111111', visitaId: 'e1111111-1111-4111-8111-111111111111', incluirAura: true },
  })
  origenReporte?: { proyectoId: string; visitaId?: string; incluirAura?: boolean };

  @ApiPropertyOptional({
    description:
      'Spec §4: solo en un reporte de roedores en revisión u observado. Sede y visita del mapa murino (las estaciones se ' +
      'corrigen allí y luego se regenera el reporte) y el informe de esa visita (las secciones de texto se corrigen en él); ' +
      '`informeVisita` es nulo si la visita no tiene informe',
    example: {
      proyectoId: 'b1111111-1111-4111-8111-111111111111',
      visitaId: 'e1111111-1111-4111-8111-111111111111',
      fechaVisita: '2026-11-24',
      informeVisita: { id: 'd2222222-2222-4222-8222-222222222222', codigo: null, estado: 'ENVIADO_A_REVISION' },
    },
  })
  correccionReporte?: {
    proyectoId: string;
    visitaId: string;
    fechaVisita: string;
    informeVisita: { id: string; codigo: string | null; estado: string } | null;
  };

  @ApiProperty({
    type: [EvidenciaDocumentoResponseDto],
    description: 'Fotos y firmas de la inspección del documento, en orden de captura (vacío si no sale de una inspección)',
  })
  evidencias!: EvidenciaDocumentoResponseDto[];

  @ApiProperty({ type: [TransicionDocumentoResponseDto], description: 'Historial en orden cronológico' })
  transiciones!: TransicionDocumentoResponseDto[];

  @ApiProperty({ type: PdfDocumentoResponseDto })
  pdf!: PdfDocumentoResponseDto;

  @ApiProperty({ type: [VersionPdfResponseDto], description: 'PDF anteriores (reemplazados al reabrir), de la más antigua a la más reciente' })
  versionesPdf!: VersionPdfResponseDto[];
}
