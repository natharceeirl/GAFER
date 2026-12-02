import { ApiProperty } from '@nestjs/swagger';

export class InsumoSnapshotItemDto {
  @ApiProperty({ example: 'i1111111-1111-1111-1111-111111111111' })
  insumoId!: string;

  @ApiProperty({ example: 'Cipermetrina 25% CE' })
  nombreHistorico!: string;

  @ApiProperty({ example: 'Cipermetrina' })
  principioActivo!: string;

  @ApiProperty({ example: 'LIQUIDO' })
  presentacion!: string;

  @ApiProperty({ example: 'L' })
  unidadMedida!: string;

  @ApiProperty({ example: 'RD-1425-2024/DIGESA/SA' })
  registroDigesa!: string;

  @ApiProperty({ example: '25% p/v' })
  concentracion!: string;

  @ApiProperty({ example: '5 ml/L' })
  dosisAplicada!: string;

  @ApiProperty({ example: 'LOTE-2026-X' })
  lote!: string;

  @ApiProperty({ example: 1.5 })
  cantidadUtilizada!: number;

  @ApiProperty({ example: '2026-09-19T19:00:00.000Z' })
  congeladoEn!: string;
}

export class SnapshotCatalogosDto {
  @ApiProperty({ type: [InsumoSnapshotItemDto] })
  insumos!: InsumoSnapshotItemDto[];

  @ApiProperty({ example: '2026-09-19T19:00:00.000Z' })
  fechaCierre!: string;
}

export class InspeccionResponseDto {
  @ApiProperty({ example: 'insp-1111111-1111-1111-1111-111111111111' })
  id!: string;

  @ApiProperty({ example: 's1111111-1111-1111-1111-111111111111' })
  servicioId!: string;

  @ApiProperty({
    example: 'c1111111-1111-4111-8111-111111111111',
    nullable: true,
    required: false,
    description: 'Visita programada que atiende la inspección; null si se abrió sin visita',
  })
  visitaId?: string | null;

  @ApiProperty({ example: 'GAFER-2026-KALLPA-001' })
  codigoInspeccion!: string;

  @ApiProperty({ example: 'BORRADOR', enum: ['BORRADOR', 'CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO', 'APROBADO'] })
  estado!: string;

  @ApiProperty({ example: 1, description: 'Versión de concurrencia y sincronización offline' })
  versionSync!: number;
}

export class InspeccionCerradaResponseDto {
  @ApiProperty({ example: 'insp-1111111-1111-1111-1111-111111111111' })
  id!: string;

  @ApiProperty({ example: 'CERRADO' })
  estado!: string;

  @ApiProperty({ example: 2 })
  versionSync!: number;

  @ApiProperty({ type: SnapshotCatalogosDto, description: 'Copia inmutable de los catálogos al momento del cierre (Sección 13)' })
  snapshotCatalogos!: SnapshotCatalogosDto;
}

export class InspeccionDetalleResponseDto extends InspeccionResponseDto {
  @ApiProperty({ example: '2026-09-19', description: 'Fecha de ejecución' })
  fechaEjecucion!: string;

  @ApiProperty({ example: '08:30', required: false, nullable: true })
  horaInicio!: string | null;

  @ApiProperty({ example: '11:45', required: false, nullable: true })
  horaFin!: string | null;

  @ApiProperty({ example: ['DNI-44556677'], type: [String] })
  tecnicosParticipantes!: string[];

  @ApiProperty({ type: SnapshotCatalogosDto, description: 'Copia inmutable de los catálogos al momento del cierre (Sección 13)' })
  snapshotCatalogos!: SnapshotCatalogosDto;

  @ApiProperty({
    type: () => ObservacionInspeccionDto,
    nullable: true,
    description:
      'GAF-48: por qué el Supervisor devolvió la inspección al técnico. Solo con estado OBSERVADO; null en cualquier otro estado',
  })
  observacion!: ObservacionInspeccionDto | null;
}

export class AutorObservacionDto {
  @ApiProperty({ example: 'SUP.UNO' })
  usuario!: string;

  @ApiProperty({ example: 'SUPERVISOR' })
  rol!: string;
}

/** GAF-48: observación vigente de una inspección devuelta al técnico (`ObservacionInspeccionSchema`). */
export class ObservacionInspeccionDto {
  @ApiProperty({ example: 'Falta la foto de la estación 12' })
  motivo!: string;

  @ApiProperty({ example: '2026-12-02T15:30:00.000Z', description: 'ISO 8601' })
  fecha!: string;

  @ApiProperty({ type: AutorObservacionDto })
  autor!: AutorObservacionDto;

  @ApiProperty({ example: 'd1111111-1111-4111-8111-111111111111', description: 'Informe observado' })
  documentoId!: string;

  @ApiProperty({ example: 'INFORME-KALLPA-001-2026' })
  documentoCodigo!: string;
}

export class ConflictoSyncDto {
  @ApiProperty({ example: '11111111-1111-4111-8111-111111111111', description: 'ID de la operación que causó el conflicto' })
  operationId!: string;

  @ApiProperty({ example: 'Colisión en estación 1: prevalece actualización más reciente' })
  motivo!: string;

  @ApiProperty({ required: false, nullable: true, description: 'Valor que fue reemplazado por la última versión' })
  valorDesplazado?: unknown;
}

export class LoteSyncResponseDto {
  @ApiProperty({ example: '22222222-2222-4222-8222-222222222222' })
  inspeccionId!: string;

  @ApiProperty({ type: [String], example: ['11111111-1111-4111-8111-111111111111'] })
  procesadas!: string[];

  @ApiProperty({ type: [String], example: [] })
  omitidasIdempotentes!: string[];

  @ApiProperty({ type: [ConflictoSyncDto] })
  conflictos!: ConflictoSyncDto[];

  @ApiProperty({ example: '2026-09-20T18:00:00.000Z' })
  serverReceivedAt!: string;
}
