import { Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { EstadoVistaPrevia } from '@gafer/contracts';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { SolicitarVistaPreviaUseCase } from '../application/solicitar-vista-previa.usecase';
import { ConsultarVistaPreviaUseCase } from '../application/consultar-vista-previa.usecase';

/**
 * Vista previa (borrador) del PDF mientras el documento está en revisión u observado. Va aparte de `GET/POST :id/pdf`:
 * el borrador nunca se entrega por las rutas del PDF final, no tiene huella SHA-256 ni versión y no cambia el documento.
 */
@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos/:id/vista-previa')
export class VistaPreviaController {
  constructor(
    private readonly solicitarVistaPrevia: SolicitarVistaPreviaUseCase,
    private readonly consultarVistaPrevia: ConsultarVistaPreviaUseCase,
  ) {}

  @Post()
  @HttpCode(202)
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Pedir la vista previa (borrador) del PDF',
    description:
      'Encola el dibujo del PDF con el mismo generador del PDF final y la marca de agua "BORRADOR". Solo para documentos ' +
      'en revisión u observados. Consulte el avance en `GET /documentos/:id/vista-previa/:solicitudId`.',
  })
  @ApiParam({ name: 'id', description: 'UUID del documento' })
  @ApiResponse({ status: 202, description: 'Vista previa encolada (`estado: PENDIENTE`)' })
  @ApiResponse({ status: 409, description: 'El documento no está en revisión ni observado' })
  @ApiResponse({ status: 503, description: 'La cola no respondió' })
  solicitar(@Param('id', new ParseUUIDPipe()) id: string): Promise<EstadoVistaPrevia> {
    return this.solicitarVistaPrevia.ejecutar(id);
  }

  @Get(':solicitudId')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Consultar el avance de una vista previa (PENDIENTE, LISTA o ERROR)' })
  @ApiResponse({ status: 404, description: 'La solicitud no existe, es de otro documento o ya venció' })
  @ApiResponse({ status: 409, description: 'El documento ya no está en revisión ni observado' })
  estado(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('solicitudId', new ParseUUIDPipe()) solicitudId: string,
  ): Promise<EstadoVistaPrevia> {
    return this.consultarVistaPrevia.estado(id, solicitudId);
  }

  @Get(':solicitudId/pdf')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({ summary: 'Ver el PDF de la vista previa (borrador)' })
  @ApiResponse({ status: 200, description: 'Archivo PDF del borrador', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } })
  @ApiResponse({ status: 404, description: 'Aún no está lista, es de otro documento o ya venció' })
  @ApiResponse({ status: 409, description: 'El documento ya no está en revisión ni observado' })
  async pdf(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('solicitudId', new ParseUUIDPipe()) solicitudId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { contenido, nombreArchivo } = await this.consultarVistaPrevia.pdf(id, solicitudId);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(contenido, { type: 'application/pdf', disposition: `inline; filename="${nombreArchivo}"`, length: contenido.length });
  }
}
