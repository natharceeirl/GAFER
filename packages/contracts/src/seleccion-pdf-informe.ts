import { z } from 'zod';
import { ImagenInformeSchema } from './contenido-informe';
import { CorreccionRegistradaSchema } from './edicion-contenido-informe';

/**
 * Qué lleva el PDF final del informe (Spec §4, §6.1, §9): antes de aprobar, el Administrador o el Supervisor elige qué
 * anexos de la biblioteca de cada insumo se adjuntan y hasta 20 fotografías (y su orden) para el panel fotográfico.
 * Sin selección guardada, el PDF lleva todos los anexos disponibles y las primeras 20 fotografías por orden de captura.
 */

/** Documentos de la biblioteca de anexos de un insumo, en el orden en que se adjuntan al PDF (GAF-50). */
export const TIPOS_ANEXO_INSUMO = ['FICHA_TECNICA', 'HOJA_MSDS', 'RESOLUCION'] as const;
export const TipoAnexoInsumoSchema = z.enum(TIPOS_ANEXO_INSUMO);
export type TipoAnexoInsumo = z.infer<typeof TipoAnexoInsumoSchema>;

export const NOMBRES_ANEXO_INSUMO: Record<TipoAnexoInsumo, string> = {
  FICHA_TECNICA: 'Ficha técnica',
  HOJA_MSDS: 'Hoja de seguridad (MSDS)',
  RESOLUCION: 'Resolución',
};

/** El panel fotográfico del PDF lleva hasta 20 fotografías, 4 por hoja (Spec §6.1). */
export const MAX_FOTOS_PDF_INFORME = 20;

const sinRepetir = <T>(valores: readonly T[]) => new Set(valores).size === valores.length;

/** Fotografías elegidas para el PDF, en el orden en que se imprimen (ids de las evidencias de la inspección). */
export const FotosSeleccionadasSchema = z
  .array(z.string().uuid())
  .max(MAX_FOTOS_PDF_INFORME, `Máximo ${MAX_FOTOS_PDF_INFORME} fotografías`)
  .refine(sinRepetir, 'Una fotografía no se puede elegir dos veces');

export const AnexosIncluidosInsumoSchema = z.object({
  insumoId: z.string().min(1),
  incluidos: z.array(TipoAnexoInsumoSchema).refine(sinRepetir, 'Un anexo no se puede repetir'),
});

/** PUT /documentos/:id/seleccion-pdf */
export const SeleccionPdfInformeSchema = z.object({
  /** Versión leída: si otra persona guardó antes, responde 409. */
  version: z.number().int().min(0),
  /** Si se omite, conserva la selección guardada. Se incluye por defecto. */
  incluirLicenciaSanitaria: z.boolean().optional(),
  /** Solo los insumos que cambian; los demás conservan lo guardado. */
  anexos: z
    .array(AnexosIncluidosInsumoSchema)
    .max(100)
    .refine((a) => sinRepetir(a.map((x) => x.insumoId)), 'Un insumo no se puede repetir')
    .optional(),
  /** `null` vuelve a las primeras 20 fotografías por orden de captura. */
  fotosSeleccionadas: FotosSeleccionadasSchema.nullable().optional(),
});
export type SeleccionPdfInforme = z.infer<typeof SeleccionPdfInformeSchema>;

/** GET /documentos/:id/seleccion-pdf */
export const EdicionSeleccionPdfInformeSchema = z.object({
  version: z.number().int().min(0),
  editable: z.boolean(),
  motivoNoEditable: z.string().nullable(),
  incluirLicenciaSanitaria: z.boolean().default(true),
  /** Insumos consumidos (con las correcciones del contenido), en el orden del PDF. */
  anexos: z.array(z.object({
    /** `null`: insumo de un registro antiguo sin id; siempre lleva todos sus anexos. */
    insumoId: z.string().nullable(),
    producto: z.string(),
    registroDigesa: z.string(),
    /** Los que el insumo tiene en la biblioteca de anexos. */
    disponibles: z.array(TipoAnexoInsumoSchema),
    /** Los que se adjuntan al PDF. */
    incluidos: z.array(TipoAnexoInsumoSchema),
  })),
  fotos: z.object({
    maximo: z.number().int().positive(),
    /** `false`: aún no se eligió; el PDF lleva las primeras por orden de captura. */
    personalizada: z.boolean(),
    /** Las que lleva el PDF, en su orden. */
    fotosSeleccionadas: z.array(z.string()),
    /** Todas las fotografías de la inspección, por orden de captura. */
    disponibles: z.array(ImagenInformeSchema),
  }),
  /** Cambios registrados en la auditoría, del más reciente al más antiguo. */
  cambios: z.array(CorreccionRegistradaSchema),
});
export type EdicionSeleccionPdfInforme = z.infer<typeof EdicionSeleccionPdfInformeSchema>;
