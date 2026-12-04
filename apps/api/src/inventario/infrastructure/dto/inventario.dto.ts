import { EntradaStockSchema, MovimientosFiltroSchema, UmbralStockSchema } from '@gafer/contracts';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class EntradaStockDto extends createZodDtoDocumentado(EntradaStockSchema, {
  insumoId: 'a1111111-1111-4111-8111-111111111111',
  lote: 'L-2600',
  cantidad: 10,
  fecha: '2026-12-03',
  proveedor: 'Distribuidora Demo',
}) {}

export class UmbralStockDto extends createZodDtoDocumentado(UmbralStockSchema, { umbralMinimo: 5 }) {}

export class MovimientosFiltroDto extends createZodDtoDocumentado(MovimientosFiltroSchema, {
  insumoId: 'a1111111-1111-4111-8111-111111111111',
  limit: 50,
}) {}
