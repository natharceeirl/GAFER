import { EstadoDocumentoSchema, ReabrirDocumentoSchema, TipoDocumentoSchema, TransicionDocumentoSchema } from '@gafer/contracts';
import { z } from 'zod';
import { createZodDtoDocumentado } from '../../../shared/infrastructure/dto/zod-dto-documentado';

const MENSAJE_TIPO = 'El campo tipo es obligatorio y debe ser INFORME o REPORTE';
const MENSAJE_ESTADO = 'Estado desconocido';
const MENSAJE_TIPO_LISTADO = 'El tipo debe ser INFORME, REPORTE o CERTIFICADO';
/** El listado también filtra certificados, que solo se emiten desde un informe (POST /documentos/:id/certificado). */
const TIPOS_LISTADO = [...TipoDocumentoSchema.options, 'CERTIFICADO'] as const;

const estadoLegible = z.enum(EstadoDocumentoSchema.options, { errorMap: () => ({ message: MENSAJE_ESTADO }) });

export const CrearDocumentoSchema = z.object({
  clienteId: z
    .string({ required_error: 'El campo clienteId es obligatorio', invalid_type_error: 'El campo clienteId es obligatorio' })
    .min(1, 'El campo clienteId es obligatorio')
    .uuid('El clienteId debe ser un UUID válido')
    .describe('Cliente al que pertenece el documento'),
  tipo: z
    .enum(TipoDocumentoSchema.options, { errorMap: () => ({ message: MENSAJE_TIPO }) })
    .describe('Tipo de documento: INFORME o REPORTE (la numeración es independiente por cliente y tipo)'),
  proyectoId: z.string().uuid('El proyectoId debe ser un UUID válido').optional().describe('Sede o proyecto del documento'),
  inspeccionId: z
    .string()
    .uuid('El inspeccionId debe ser un UUID válido')
    .optional()
    .describe(
      'Inspección cerrada de la que sale el documento (sus fotos y la firma del cliente van al PDF). Debe ser del mismo ' +
        'cliente (y proyecto, si se indica) y no tener ya un documento',
    ),
});

/** GAF-48: observar exige motivo (el contrato lo valida y nombra el campo `motivo` en el 400). */
export const TransicionarDocumentoSchema = TransicionDocumentoSchema;

export const ListarDocumentosQuerySchema = z.object({
  estado: estadoLegible.optional().describe('Filtra por estado; la cola de revisión es ENVIADO_A_REVISION'),
  tipo: z.enum(TIPOS_LISTADO, { errorMap: () => ({ message: MENSAJE_TIPO_LISTADO }) }).optional().describe('Filtra por tipo'),
  clienteId: z.string().uuid('El clienteId debe ser un UUID válido').optional().describe('Filtra por cliente'),
});

export class CrearDocumentoDto extends createZodDtoDocumentado(CrearDocumentoSchema, {
  clienteId: 'a1111111-1111-4111-8111-111111111111',
  tipo: 'INFORME',
  proyectoId: 'b1111111-1111-4111-8111-111111111111',
  inspeccionId: 'c1111111-1111-4111-8111-111111111111',
}) {}

export class TransicionarDocumentoDto extends createZodDtoDocumentado(TransicionarDocumentoSchema, {
  nuevoEstado: 'ENVIADO_A_REVISION',
  motivo: 'Documento listo para revisión',
}) {}

export class ListarDocumentosQueryDto extends createZodDtoDocumentado(ListarDocumentosQuerySchema, {
  estado: 'ENVIADO_A_REVISION',
  tipo: 'INFORME',
  clienteId: 'a1111111-1111-4111-8111-111111111111',
}) {}

/** GAF-51: el motivo es obligatorio (mínimo 10 caracteres) y el 400 nombra el campo `motivo`. */
export class ReabrirDocumentoDto extends createZodDtoDocumentado(ReabrirDocumentoSchema, {
  motivoCatalogo: 'Solicitud del cliente',
  detalle: 'El cliente reporta un error en el lote del cebo',
}) {}
