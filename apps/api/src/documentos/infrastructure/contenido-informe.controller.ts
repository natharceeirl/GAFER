import { Controller, Get, Header, Param, ParseUUIDPipe, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { ContenidoInforme, ContenidoReporteRoedores } from '@gafer/contracts';
import { Roles } from '../../auth/infrastructure/decorators/roles.decorator';
import { LeerContenidoInformeUseCase } from '../application/leer-contenido-informe.usecase';

@ApiTags('Fase 2 - Documentos')
@ApiBearerAuth()
@Controller('documentos/:id')
export class ContenidoInformeController {
  constructor(private readonly lectura: LeerContenidoInformeUseCase) {}

  @Get('contenido')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Consultar el contenido del informe de una inspección' })
  contenido(@Param('id', new ParseUUIDPipe()) id: string): Promise<ContenidoInforme> {
    return this.lectura.ejecutar(id);
  }

  @Get('contenido-reporte')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Consultar el contenido de un reporte de inspección de roedores' })
  contenidoReporte(@Param('id', new ParseUUIDPipe()) id: string): Promise<ContenidoReporteRoedores> {
    return this.lectura.reporte(id);
  }

  @Get('evidencias/:evidenciaId/archivo')
  @Roles('ADMINISTRADOR', 'SUPERVISOR')
  @ApiOperation({ summary: 'Ver una foto o firma de la inspección del documento' })
  async archivo(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('evidenciaId') evidenciaId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { bytes, tipo } = await this.lectura.archivo(id, evidenciaId);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(bytes, { type: tipo });
  }
}
