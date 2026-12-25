import {
  ClientesSinServicioQuerySchema,
  ControlActividadesQuerySchema,
  HistorialServiciosQuerySchema,
  EstadisticasDrtQuerySchema,
  FiltroEstadisticasOperacionSchema,
  ResumenClientesQuerySchema,
} from '@gafer/contracts';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class ResumenClientesQueryDto extends createZodDtoDocumentado(ResumenClientesQuerySchema, {
  desde: '2026-11-01',
  hasta: '2026-11-30',
  tipoServicio: 'DRT',
}) {}

export class ControlActividadesQueryDto extends createZodDtoDocumentado(ControlActividadesQuerySchema, {
  desde: '2026-11-01',
  hasta: '2026-11-30',
  tecnicoId: 'b1111111-1111-4111-8111-111111111111',
  clienteId: '11111111-1111-4111-8111-111111111111',
  proyectoId: '77777777-7777-4777-8777-777777777777',
  tipoServicio: 'DRT',
}) {}

export class EstadisticasDrtQueryDto extends createZodDtoDocumentado(EstadisticasDrtQuerySchema, {
  desde: '2026-11-01',
  hasta: '2026-11-30',
  clienteId: '11111111-1111-4111-8111-111111111111',
  proyectoId: '77777777-7777-4777-8777-777777777777',
  area: 'Almacén',
}) {}

export class FiltroEstadisticasOperacionDto extends createZodDtoDocumentado(FiltroEstadisticasOperacionSchema, {
  desde: '2026-10-01',
  hasta: '2026-11-30',
  clienteId: '11111111-1111-4111-8111-111111111111',
  proyectoId: '77777777-7777-4777-8777-777777777777',
  tecnicoId: 'b1111111-1111-4111-8111-111111111111',
  tipoServicio: 'DSF',
}) {}

export class ClientesSinServicioQueryDto extends createZodDtoDocumentado(ClientesSinServicioQuerySchema, { tipoServicio: 'DRT' }) {}

export class HistorialServiciosQueryDto extends createZodDtoDocumentado(HistorialServiciosQuerySchema, {
  orden: 'servicio',
  limit: 20,
  offset: 0,
  proyectoId: '77777777-7777-4777-8777-777777777777',
  tipoServicio: 'DRT',
}) {}
