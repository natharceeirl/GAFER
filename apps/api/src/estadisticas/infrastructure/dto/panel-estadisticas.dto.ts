import { ControlActividadesQuerySchema, ResumenClientesQuerySchema } from '@gafer/contracts';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class ResumenClientesQueryDto extends createZodDtoDocumentado(ResumenClientesQuerySchema, {
  desde: '2026-11-01',
  hasta: '2026-11-30',
}) {}

export class ControlActividadesQueryDto extends createZodDtoDocumentado(ControlActividadesQuerySchema, {
  desde: '2026-11-01',
  hasta: '2026-11-30',
  tecnicoId: 'b1111111-1111-4111-8111-111111111111',
}) {}
