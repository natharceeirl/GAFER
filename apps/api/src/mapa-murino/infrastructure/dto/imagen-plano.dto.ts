import { ConfirmarImagenPlanoSchema, SolicitarSubidaImagenPlanoSchema, UbicarEstacionEnImagenSchema } from '@gafer/contracts';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class SolicitarSubidaImagenPlanoDto extends createZodDtoDocumentado(SolicitarSubidaImagenPlanoSchema, {
  contentType: 'image/png',
  tamanoBytes: 524288,
}) {}

export class ConfirmarImagenPlanoDto extends createZodDtoDocumentado(ConfirmarImagenPlanoSchema, {
  key: 'planos/c1111111-1111-4111-8111-111111111111/0f8fad5b-d9cb-469f-a165-70867728950e.png',
}) {}

export class UbicarEstacionEnImagenDto extends createZodDtoDocumentado(UbicarEstacionEnImagenSchema, {
  posicion: { x: 0.35, y: 0.6 },
}) {}
