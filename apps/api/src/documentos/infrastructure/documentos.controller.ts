import { motivoDeReapertura } from '@gafer/contracts';
import { Body, Controller, Get, HttpCode, Inject, Optional, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiCreatedResponse, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CrearDocumentoUseCase } from '../application/crear-documento.usecase';
import { TransicionarDocumentoUseCase } from '../application/transicionar-documento.usecase';
import { ListarDocumentosUseCase } from '../application/listar-documentos.usecase';
import { ObtenerDocumentoUseCase } from '../application/obtener-documento.usecase';
import { SolicitarPdfDocumentoUseCase } from '../application/solicitar-pdf-documento.usecase';
import { ObtenerPdfDocumentoUseCase, PdfDescargable, PdfIntegridadException } from '../application/obtener-pdf-documento.usecase';
import { ReabrirDocumentoUseCase } from '../application/reabrir-documento.usecase';
import { ObtenerPdfVersionDocumentoUseCase } from '../application/obtener-pdf-version-documento.usecase';
import { ActorDocumento } from '../domain/documento';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { UsuarioActual } from '../../auth/infrastructure/decorators/usuario-actual.decorator';
import { TokenPayload } from '../../auth/domain/ports/token.service.port';
import { AuditoriaService } from '../../shared/auditoria/auditoria.service';
import { BadRequestErrorDto, NotFoundErrorDto } from '../../shared/infrastructure/dto/error-response.dto';
import { CrearDocumentoDto, ListarDocumentosQueryDto, ReabrirDocumentoDto, TransicionarDocumentoDto } from './dto/documentos.dto';
import {
  DocumentoCreadoResponseDto,
  DocumentoDetalleResponseDto,
  DocumentoResumenResponseDto,
  DocumentoReabiertoResponseDto,
  DocumentoTransicionadoResponseDto,
  PdfSolicitadoResponseDto,
} from './dto/documentos-response.dto';

function actorDe(usuario: TokenPayload): ActorDocumento {
  return { id: usuario.id, usuario: usuario.usuario, rol: usuario.cargo };
}

@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos')
export class DocumentosController {
  constructor(
    private readonly crearDocumento: CrearDocumentoUseCase,
    private readonly transicionarDocumento: TransicionarDocumentoUseCase,
    private readonly listarDocumentos: ListarDocumentosUseCase,
    private readonly obtenerDocumento: ObtenerDocumentoUseCase,
    @Optional() @Inject(AuditoriaService) private readonly auditoria: AuditoriaService | undefined,
    private readonly solicitarPdf: SolicitarPdfDocumentoUseCase,
    private readonly obtenerPdf: ObtenerPdfDocumentoUseCase,
    private readonly reabrirDocumento: ReabrirDocumentoUseCase,
    private readonly obtenerPdfVersion: ObtenerPdfVersionDocumentoUseCase,
  ) {}

  @Get()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Listar documentos (cola de revisión del Supervisor)',
    description:
      'Devuelve los documentos, del más reciente al más antiguo. Con `estado=ENVIADO_A_REVISION` es la cola de revisión. ' +
      'El Técnico Operador no tiene acceso: solo trabaja desde la app móvil.',
  })
  @ApiOkResponse({ type: [DocumentoResumenResponseDto] })
  @ApiResponse({ status: 400, description: 'Filtro inválido', type: BadRequestErrorDto })
  async listar(@Query() query: ListarDocumentosQueryDto): Promise<DocumentoResumenResponseDto[]> {
    return this.listarDocumentos.ejecutar({ estado: query.estado, tipo: query.tipo, clienteId: query.clienteId });
  }

  @Get(':id')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Obtener un documento con su historial de transiciones',
    description: 'Cada cambio de estado queda registrado con quién lo hizo, cuándo y el motivo.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiOkResponse({ type: DocumentoDetalleResponseDto })
  @ApiResponse({ status: 404, description: 'Documento no encontrado', type: NotFoundErrorDto })
  async obtener(@Param('id', new ParseUUIDPipe()) id: string): Promise<DocumentoDetalleResponseDto> {
    return this.obtenerDocumento.ejecutar(id);
  }

  @Get(':id/pdf')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Descargar el PDF del documento',
    description:
      'Entrega el PDF ya generado (`application/pdf`) tras verificar que sus bytes coinciden con la huella SHA-256 guardada; ' +
      'si no coinciden responde 500 y registra un evento de auditoría. Cada descarga entregada queda auditada (DESCARGAR_PDF: quién, cuándo, documento y SHA-256). Responde 409 mientras no esté generado (o si la generación falló, ' +
      'con el motivo) y 404 si el documento no existe.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiOkResponse({ description: 'Archivo PDF', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 404, description: 'Documento no encontrado', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'El PDF todavía no está generado' })
  @ApiResponse({ status: 500, description: 'El archivo almacenado no coincide con su huella SHA-256 (se audita y no se entrega)' })
  async descargarPdf(@Param('id', new ParseUUIDPipe()) id: string, @Res() res: Response, @UsuarioActual() usuario: TokenPayload): Promise<void> {
    let pdf;
    try {
      pdf = await this.obtenerPdf.ejecutar(id);
    } catch (error) {
      if (error instanceof PdfIntegridadException) {
        // Un PDF emitido que no coincide con su huella es un incidente: queda constancia además del 500.
        await this.auditoria?.registrarEvento({
          actorId: usuario.id,
          actorUsuario: usuario.usuario,
          actorRol: usuario.cargo,
          modulo: 'DOCUMENTOS',
          accion: 'PDF_INTEGRIDAD_FALLIDA',
          entidad: 'documento',
          entidadId: id,
          payloadNuevo: { motivo: error.message },
        });
      }
      throw error;
    }
    // GAF-52: cada descarga queda registrada (quién, cuándo, qué documento y la huella de los bytes servidos). Se audita
    // antes de entregar: si no se puede dejar constancia, la descarga no ocurre.
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'DESCARGAR_PDF',
      entidad: 'documento',
      entidadId: id,
      payloadNuevo: { codigo: pdf.codigo, sha256: pdf.sha256 },
    });
    entregarPdf(res, pdf);
  }

  @Get(':id/pdf/versiones/:version')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Descargar una versión anterior del PDF del documento (GAF-51)',
    description:
      'Cuando el Administrador reabre un documento aprobado, su PDF emitido se conserva como versión anterior: nunca se borra ' +
      'ni se sobrescribe. Se entrega tras verificar su huella SHA-256 (si no coincide responde 500 y se audita). Cada descarga ' +
      'queda auditada (DESCARGAR_PDF_VERSION: quién, cuándo, documento, versión y SHA-256). 404 si la versión no existe.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiParam({ name: 'version', description: 'Número de la versión anterior (1, 2, ...)' })
  @ApiOkResponse({ description: 'Archivo PDF', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 404, description: 'Documento o versión no encontrados', type: NotFoundErrorDto })
  @ApiResponse({ status: 500, description: 'El archivo almacenado no coincide con su huella SHA-256 (se audita y no se entrega)' })
  async descargarPdfVersion(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('version', new ParseIntPipe()) version: number,
    @Res() res: Response,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<void> {
    let pdf;
    try {
      pdf = await this.obtenerPdfVersion.ejecutar(id, version);
    } catch (error) {
      if (error instanceof PdfIntegridadException) {
        await this.auditoria?.registrarEvento({
          actorId: usuario.id,
          actorUsuario: usuario.usuario,
          actorRol: usuario.cargo,
          modulo: 'DOCUMENTOS',
          accion: 'PDF_INTEGRIDAD_FALLIDA',
          entidad: 'documento',
          entidadId: id,
          payloadNuevo: { motivo: error.message, version },
        });
      }
      throw error;
    }
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'DESCARGAR_PDF_VERSION',
      entidad: 'documento',
      entidadId: id,
      payloadNuevo: { codigo: pdf.codigo, version: pdf.version, sha256: pdf.sha256 },
    });
    entregarPdf(res, pdf);
  }

  @Post(':id/pdf')
  @HttpCode(202)
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Generar (o reintentar) el PDF del documento',
    description:
      'No renderiza en la petición: deja el PDF en PENDIENTE y encola el trabajo para el worker. Solo para documentos ' +
      'aprobados. Sirve para reintentar tras un error; un PDF ya emitido es inmutable y no se regenera (409). Consulte el estado en `GET /documentos/:id` (campo `pdf`).',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiResponse({ status: 202, description: 'Trabajo encolado', type: PdfSolicitadoResponseDto })
  @ApiResponse({ status: 404, description: 'Documento no encontrado', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'El documento aún no está aprobado, o su PDF ya fue emitido (inmutable)' })
  @ApiResponse({ status: 503, description: 'No se pudo encolar el trabajo (cola no disponible)' })
  async generarPdf(@Param('id', new ParseUUIDPipe()) id: string, @UsuarioActual() usuario: TokenPayload): Promise<PdfSolicitadoResponseDto> {
    await this.solicitarPdf.ejecutar(id);
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'GENERAR_PDF',
      entidad: 'documento',
      entidadId: id,
      payloadNuevo: { pdfEstado: 'PENDIENTE' },
    });
    return { id, pdfEstado: 'PENDIENTE' };
  }

  @Post()
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Crear documento (el número correlativo se asigna al aprobarlo)',
    description:
      'Spec §2: informes y reportes se numeran por cliente y tipo al APROBARLOS; mientras tanto `codigo` y ' +
      '`numeroCorrelativo` son `null`. El contador nunca se reinicia por año y lo asigna la base de datos de forma ' +
      'atómica. Con `inspeccionId` el documento queda vinculado a esa ' +
      'inspección cerrada (su PDF lleva las fotos y la firma del cliente); el cierre de una inspección ya emite su informe, ' +
      'así que esto sirve para inspecciones cerradas que aún no tienen documento.',
  })
  @ApiCreatedResponse({ type: DocumentoCreadoResponseDto })
  @ApiResponse({ status: 400, description: 'Datos inválidos, o la inspección es de otro cliente o proyecto', type: BadRequestErrorDto })
  @ApiResponse({ status: 404, description: 'Cliente o inspección no encontrados', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'La inspección aún no está cerrada o ya tiene un documento' })
  async crear(@Body() dto: CrearDocumentoDto, @UsuarioActual() usuario: TokenPayload): Promise<DocumentoCreadoResponseDto> {
    const documento = await this.crearDocumento.ejecutar(
      dto.clienteId,
      dto.tipo,
      actorDe(usuario),
      dto.proyectoId ?? null,
      dto.inspeccionId ?? null,
    );
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'CREAR',
      entidad: 'documento',
      entidadId: documento.id,
      payloadNuevo: {
        codigo: documento.codigo,
        tipo: documento.tipo,
        estado: documento.getEstado(),
        ...(documento.inspeccionId ? { inspeccionId: documento.inspeccionId } : {}),
      },
    });
    return {
      id: documento.id,
      codigo: documento.codigo,
      tipo: documento.tipo,
      numeroCorrelativo: documento.numeroCorrelativo,
      estado: documento.getEstado(),
    };
  }

  @Post(':id/transicion')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Cambiar el estado de un documento',
    description:
      'BORRADOR → CERRADO → ENVIADO_A_REVISION → (OBSERVADO | APROBADO) → ENVIADO. ' +
      'Una transición no permitida responde 400. Cada cambio queda en el historial. Observar (Administrador o Supervisor) exige ' +
      '`motivo` (mínimo 10 caracteres; si falta responde 400 nombrando el campo) y, si el documento sale de una inspección, ' +
      'la devuelve al técnico (inspección OBSERVADO) en la misma transacción; al volver a cerrarla, el mismo documento regresa a ' +
      'ENVIADO_A_REVISION. Aprobar asigna el número correlativo del cliente y tipo (spec §2) en la misma transacción; ' +
      'un INFORME observado puede pasar directamente a APROBADO (corregido en Web): conserva su número si ya lo tenía o lo ' +
      'recibe en ese momento. ' +
      'Si su inspección sigue observada, se cierra en la misma transacción. Una aprobación rechazada no consume número. ' +
      'APROBADO → ENVIADO marca el documento como enviado al cliente. ' +
      'Un REPORTE o CERTIFICADO en OBSERVADO puede pasar a ANULADO con motivo; queda en el historial y en el listado. ' +
      'GAF-39: no se aprueba un documento cuya inspección tiene fotos o firmas pendientes de llegar al servidor (409): ' +
      'el PDF aprobado es inmutable y no debe salir sin ellas.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiOkResponse({ type: DocumentoTransicionadoResponseDto })
  @ApiResponse({ status: 400, description: 'Transición no permitida o datos inválidos', type: BadRequestErrorDto })
  @ApiResponse({ status: 404, description: 'Documento no encontrado', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'Anulación no permitida, evidencia pendiente o inspección que no se puede devolver' })
  async transicionar(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TransicionarDocumentoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<DocumentoTransicionadoResponseDto> {
    const { documento, estadoAnterior } = await this.transicionarDocumento.ejecutarConAnterior(
      id,
      dto.nuevoEstado,
      actorDe(usuario),
      dto.motivo,
    );
    // Cada transición administrativa registra el estado anterior y el nuevo (GAF-75).
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'TRANSICION',
      entidad: 'documento',
      entidadId: documento.id,
      payloadAnterior: { estado: estadoAnterior },
      // Spec §2: la aprobación asigna el número correlativo; la auditoría deja constancia de cuál fue.
      payloadNuevo:
        dto.nuevoEstado === 'APROBADO'
          ? { estado: documento.getEstado(), codigo: documento.codigo, numeroCorrelativo: documento.numeroCorrelativo }
          : { estado: documento.getEstado() },
      detalles: dto.motivo ? { motivo: dto.motivo } : {},
    });
    return { id: documento.id, estado: documento.getEstado(), codigo: documento.codigo, numeroCorrelativo: documento.numeroCorrelativo };
  }

  @Post(':id/reabrir')
  @Roles('ADMINISTRADOR')
  @ApiOperation({
    summary: 'Reabrir un documento aprobado para modificarlo (solo Administrador, GAF-51)',
    description:
      'Decisión C4: solo el Administrador modifica un documento APROBADO (o ya ENVIADO al cliente), y debe elegir un motivo ' +
      'del catálogo "Motivos de modificación" (spec §7.7), con un detalle opcional; si falta o no está en el catálogo responde 400. El documento vuelve a OBSERVADO con el mismo número y código; si sale de ' +
      'una inspección, esta vuelve al técnico (OBSERVADO) para que la corrija y la cierre otra vez, y el documento regresa a la ' +
      'cola de revisión. Si el informe se corrige en Web, el Administrador o Supervisor puede aprobarlo desde OBSERVADO. ' +
      'El PDF emitido se conserva como versión anterior (con su huella SHA-256) y la nueva aprobación emite ' +
      'otro PDF del informe. Para reportes y certificados, la reapertura permite anular el documento. ' +
      'Queda en el historial (con el motivo) y en la auditoría (REABRIR_PARA_MODIFICAR, con valor anterior y nuevo). ' +
      'El Supervisor y el Técnico no pueden (403). 409 si el documento no está aprobado o su PDF se está generando.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiCreatedResponse({ type: DocumentoReabiertoResponseDto })
  @ApiResponse({ status: 400, description: 'Falta el motivo o no está en el catálogo de motivos de modificación', type: BadRequestErrorDto })
  @ApiResponse({ status: 403, description: 'Solo el Administrador puede reabrir un documento aprobado' })
  @ApiResponse({ status: 404, description: 'Documento no encontrado', type: NotFoundErrorDto })
  @ApiResponse({ status: 409, description: 'El documento no está aprobado, su PDF se está generando o su inspección no se puede devolver' })
  async reabrir(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReabrirDocumentoDto,
    @UsuarioActual() usuario: TokenPayload,
  ): Promise<DocumentoReabiertoResponseDto> {
    const motivo = motivoDeReapertura(dto);
    const { documento, anterior } = await this.reabrirDocumento.ejecutar(id, actorDe(usuario), motivo, dto.motivoCatalogo);
    const pdf = documento.getPdf();
    await this.auditoria?.registrarEvento({
      actorId: usuario.id,
      actorUsuario: usuario.usuario,
      actorRol: usuario.cargo,
      modulo: 'DOCUMENTOS',
      accion: 'REABRIR_PARA_MODIFICAR',
      entidad: 'documento',
      entidadId: documento.id,
      payloadAnterior: {
        estado: anterior.estado,
        pdfEstado: anterior.pdf.estado,
        pdfVersion: anterior.pdf.version,
        pdfSha256: anterior.pdf.sha256,
        pdfStorageKey: anterior.pdf.storageKey,
      },
      payloadNuevo: {
        estado: documento.getEstado(),
        pdfEstado: pdf.estado,
        pdfVersion: documento.getVersionPdf(),
        pdfSha256: pdf.sha256,
        pdfStorageKey: pdf.storageKey,
      },
      detalles: { motivo, motivoCatalogo: dto.motivoCatalogo, detalle: dto.detalle?.trim() || null },
    });
    return { id: documento.id, estado: documento.getEstado(), versionPdf: documento.getVersionPdf() };
  }
}

function entregarPdf(res: Response, pdf: PdfDescargable): void {
  res
    .status(200)
    .set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${pdf.nombreArchivo}"`,
      'Content-Length': String(pdf.contenido.length),
      'Cache-Control': 'private, no-store',
    })
    .end(pdf.contenido);
}
