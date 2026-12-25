import {
  CampoPersonalizadoActualizacionSchema,
  CampoPersonalizadoRegistroSchema,
  CatalogoEtiquetasActualizacionSchema,
  VinculosCatalogoActualizacionSchema,
} from '@gafer/contracts';
import { createZodDto } from 'nestjs-zod';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class ActualizarVinculosCatalogoTextoDto extends createZodDtoDocumentado(VinculosCatalogoActualizacionSchema, {
  vinculos: { 'Excretas frescas': { servicios: ['DRT'] } },
}) {}

export class ActualizarCatalogoEtiquetasDto extends createZodDtoDocumentado(CatalogoEtiquetasActualizacionSchema, {
  opciones: [{ codigo: 'BLOQUE_5G', etiqueta: 'Bloque de 5 g' }],
}) {}

export class CrearCampoPersonalizadoDto extends createZodDto(CampoPersonalizadoRegistroSchema) {}

export class ActualizarCampoPersonalizadoDto extends createZodDto(CampoPersonalizadoActualizacionSchema) {}
