import {
  CampoPersonalizadoActualizacionSchema,
  CampoPersonalizadoRegistroSchema,
  CatalogoEtiquetasActualizacionSchema,
  OpcionEtiquetadaSchema,
  VinculosCatalogoActualizacionSchema,
} from '@gafer/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

export class ActualizarVinculosCatalogoTextoDto extends createZodDtoDocumentado(VinculosCatalogoActualizacionSchema, {
  vinculos: { 'Excretas frescas': { servicios: ['DRT'] } },
}) {}

export class ActualizarCatalogoEtiquetasDto extends createZodDtoDocumentado(CatalogoEtiquetasActualizacionSchema, {
  opciones: [{ codigo: 'BLOQUE_5G', etiqueta: 'Bloque de 5 g' }],
}) {}

export class AgregarOpcionPersonalizadaDto extends createZodDto(OpcionEtiquetadaSchema.strict()) {}

export class EditarOpcionPersonalizadaDto extends createZodDto(OpcionEtiquetadaSchema.pick({ etiqueta: true }).extend({
  activo: z.boolean(),
}).partial().strict().refine((cambios) => cambios.etiqueta !== undefined || cambios.activo !== undefined, {
  message: 'Indique una etiqueta nueva o cambie el estado de la opción',
})) {}

export class CrearCampoPersonalizadoDto extends createZodDto(CampoPersonalizadoRegistroSchema) {}

export class ActualizarCampoPersonalizadoDto extends createZodDto(CampoPersonalizadoActualizacionSchema) {}
