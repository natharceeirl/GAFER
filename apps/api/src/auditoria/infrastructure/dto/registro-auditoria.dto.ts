import { ConsultaAuditoriaFiltrosSchema, ExportacionAuditoriaFiltrosSchema } from '@gafer/contracts';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

const EJEMPLOS_FILTROS = {
  modulo: 'DOCUMENTOS',
  accion: 'TRANSICION',
  entidad: 'documento',
  entidadId: '7d0c6d5e-0d1a-4f43-9d0e-2f3a8f6f9a11',
  actorUsuario: 'SUP.UNO',
  actorRol: 'SUPERVISOR',
  texto: 'APROBADO',
  desde: '2026-01-01',
  hasta: '2026-12-31',
} as const;

export class ConsultaRegistroAuditoriaDto extends createZodDtoDocumentado(ConsultaAuditoriaFiltrosSchema, {
  ...EJEMPLOS_FILTROS,
  limit: 20,
  offset: 0,
}) {}

export class ExportacionRegistroAuditoriaDto extends createZodDtoDocumentado(
  ExportacionAuditoriaFiltrosSchema,
  EJEMPLOS_FILTROS,
) {}
