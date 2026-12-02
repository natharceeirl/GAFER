import { VisitaActualizacionSchema, VisitaRegistroSchema, VisitasFiltroSchema } from '@gafer/contracts';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class VisitaRegistroDto extends createZodDtoDocumentado(VisitaRegistroSchema, {
  servicioId: 'a1111111-1111-4111-8111-111111111111',
  fecha: '2026-12-05',
  hora: '08:30',
  tecnicoTitularId: 'b1111111-1111-4111-8111-111111111111',
  observaciones: 'Coordinar ingreso con vigilancia',
}) {}

export class VisitaActualizacionDto extends createZodDtoDocumentado(VisitaActualizacionSchema, {
  fecha: '2026-12-06',
  hora: '10:00',
  tecnicoTitularId: null,
}) {}

export class VisitasFiltroDto extends createZodDtoDocumentado(VisitasFiltroSchema, {
  desde: '2026-12-01',
  hasta: '2026-12-31',
  sinTitular: 'true',
}) {}
