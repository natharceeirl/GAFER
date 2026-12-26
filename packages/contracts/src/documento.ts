import { z } from 'zod';
import { FechaSchema } from './comun';

export const EstadoDocumentoSchema = z.enum([
  'BORRADOR',
  'CERRADO',
  'ENVIADO_A_REVISION',
  'OBSERVADO',
  'APROBADO',
  'ENVIADO',
  'ANULADO',
]);
export type EstadoDocumento = z.infer<typeof EstadoDocumentoSchema>;

/** Nombre legible de cada estado, el mismo en la web y en los mensajes del servidor. */
export const ETIQUETAS_ESTADO_DOCUMENTO: Record<EstadoDocumento, string> = {
  BORRADOR: 'Borrador',
  CERRADO: 'Cerrado',
  ENVIADO_A_REVISION: 'En revisión',
  OBSERVADO: 'Observado',
  APROBADO: 'Aprobado',
  ENVIADO: 'Enviado',
  ANULADO: 'Anulado',
};

/**
 * Spec §2: el número correlativo (y con él el código `TIPO-CLIENTE-N°-AÑO`) se asigna al aprobar el documento. Antes el
 * API devuelve `codigo: null`; este es el texto que se muestra en su lugar.
 */
export const TEXTO_SIN_NUMERO_DOCUMENTO = 'Sin número (se asigna al aprobar)';

/** Código para mostrar solo (celda, encabezado, etiqueta): el código o el aviso de que aún no tiene número. */
export function codigoDocumentoVisible(codigo: string | null | undefined): string {
  return codigo || TEXTO_SIN_NUMERO_DOCUMENTO;
}

/** Código dentro de una frase («el informe INFORME-KAPPA-014-2026» / «el informe sin número»). */
export function codigoEnFrase(codigo: string | null | undefined): string {
  return codigo || 'sin número';
}

/** Largo mínimo (sin espacios al inicio ni al final) del motivo con que se observa un documento (GAF-48). */
export const MOTIVO_OBSERVACION_MINIMO = 10;
export const MOTIVO_TRANSICION_MAXIMO = 500;

/**
 * Cuerpo de `POST /documentos/:id/transicion`. Las reglas de qué estado sigue a cuál viven en el dominio del
 * servidor; aquí solo la forma: observar devuelve el documento al técnico y exige explicarle qué corregir.
 */
export const TransicionDocumentoSchema = z
  .object({
    nuevoEstado: z
      .enum(EstadoDocumentoSchema.options, { errorMap: () => ({ message: 'Estado desconocido' }) })
      .describe('Estado al que pasa el documento'),
    motivo: z
      .string()
      .trim()
      .max(MOTIVO_TRANSICION_MAXIMO, `El motivo no puede superar ${MOTIVO_TRANSICION_MAXIMO} caracteres`)
      .optional()
      .describe(`Motivo de la transición; obligatorio al observar (mínimo ${MOTIVO_OBSERVACION_MINIMO} caracteres) o anular`),
  })
  .superRefine((transicion, ctx) => {
    if (transicion.nuevoEstado === 'ANULADO' && !transicion.motivo) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['motivo'], message: 'El motivo es obligatorio para anular el documento' });
    }
    if (transicion.nuevoEstado !== 'OBSERVADO') return;
    if ((transicion.motivo ?? '').length < MOTIVO_OBSERVACION_MINIMO) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['motivo'],
        message: `El motivo es obligatorio para observar el documento (mínimo ${MOTIVO_OBSERVACION_MINIMO} caracteres)`,
      });
    }
  });
export type TransicionDocumento = z.infer<typeof TransicionDocumentoSchema>;

/** Largo máximo de un motivo del catálogo de motivos de modificación. */
export const MOTIVO_CATALOGO_MAXIMO = 200;

/**
 * Texto que queda en el historial, en la observación al técnico y en la versión del PDF reemplazada: el motivo
 * predefinido y, si se escribió, el detalle.
 */
export function motivoDeReapertura({ motivoCatalogo, detalle }: { motivoCatalogo: string; detalle?: string | null }): string {
  const extra = detalle?.trim();
  return extra ? `${motivoCatalogo.trim()} — ${extra}` : motivoCatalogo.trim();
}

/**
 * Cuerpo de `POST /documentos/:id/reabrir` (GAF-51, decisión C4). Solo el Administrador modifica un documento aprobado:
 * lo reabre eligiendo un motivo del catálogo de motivos de modificación (spec §7.7) y, si hace falta, un detalle. El
 * servidor comprueba que el motivo esté en el catálogo; ambos quedan en el historial y en la auditoría.
 */
export const ReabrirDocumentoSchema = z
  .object({
    motivoCatalogo: z
      .string({ required_error: 'Elija un motivo de modificación del catálogo', invalid_type_error: 'El motivo debe ser texto' })
      .trim()
      .min(1, 'Elija un motivo de modificación del catálogo')
      .max(MOTIVO_CATALOGO_MAXIMO, `El motivo no puede superar ${MOTIVO_CATALOGO_MAXIMO} caracteres`)
      .describe('Motivo predefinido del catálogo "motivos-modificacion" (spec §7.7)'),
    detalle: z
      .string({ invalid_type_error: 'El detalle debe ser texto' })
      .trim()
      .max(MOTIVO_TRANSICION_MAXIMO, `El detalle no puede superar ${MOTIVO_TRANSICION_MAXIMO} caracteres`)
      .nullish()
      .describe('Detalle opcional que precisa el motivo'),
  })
  .superRefine((cuerpo, ctx) => {
    if (motivoDeReapertura(cuerpo).length > MOTIVO_TRANSICION_MAXIMO) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['detalle'],
        message: `El motivo con su detalle no puede superar ${MOTIVO_TRANSICION_MAXIMO} caracteres`,
      });
    }
  });
export type ReabrirDocumento = z.infer<typeof ReabrirDocumentoSchema>;

const ActorResumenSchema = z.object({ usuario: z.string().min(1), rol: z.string() });

/** PDF emitido que quedó reemplazado al reabrir el documento (GAF-51). Se conserva con su huella original. */
export const VersionPdfDocumentoSchema = z.object({
  version: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'La huella debe ser un SHA-256 hexadecimal'),
  generadoAt: z.string().nullable(),
  aprobadoPor: ActorResumenSchema.nullable(),
  reemplazadoPor: ActorResumenSchema,
  motivo: z.string(),
  reemplazadoAt: z.string(),
});
export type VersionPdfDocumento = z.infer<typeof VersionPdfDocumentoSchema>;

export const TipoDocumentoSchema = z.enum(['INFORME', 'REPORTE']);
export type TipoDocumento = z.infer<typeof TipoDocumentoSchema>;

/**
 * Spec §8.3 (ENVIADO A REVISIÓN): el Supervisor revisa el documento antes de aprobarlo. El Reporte de Inspección de
 * Roedores es sobre todo visual (mapa, tabla de calor, gráficos §10.2), así que se revisa con una vista previa (borrador)
 * del PDF con la marca de agua "BORRADOR". Solo mientras está en revisión u observado: desde la aprobación existe el
 * PDF final. El informe no la lleva: su contenido ya se ve y se corrige en la revisión.
 */
export const ESTADOS_CON_VISTA_PREVIA = ['ENVIADO_A_REVISION', 'OBSERVADO'] as const satisfies readonly EstadoDocumento[];
export const TIPOS_CON_VISTA_PREVIA = ['REPORTE'] as const satisfies readonly TipoDocumento[];

export function admiteVistaPrevia(tipo: string, estado: string): boolean {
  return (TIPOS_CON_VISTA_PREVIA as readonly string[]).includes(tipo) && (ESTADOS_CON_VISTA_PREVIA as readonly string[]).includes(estado);
}

/** Pasado este tiempo sin que el worker termine, la solicitud se informa como fallida (el servicio de PDF no respondió). */
export const TIEMPO_MAXIMO_VISTA_PREVIA_MS = 120_000;
export const MENSAJE_VISTA_PREVIA_SIN_RESPUESTA =
  'No se pudo generar la vista previa: el servicio de PDF no respondió. Intente de nuevo.';

/**
 * Respuesta de `POST /documentos/:id/vista-previa` y `GET /documentos/:id/vista-previa/:solicitudId`. La vista previa
 * se dibuja en el worker; mientras está `PENDIENTE` la web vuelve a consultar.
 */
export const EstadoVistaPreviaSchema = z.object({
  solicitudId: z.string().uuid(),
  estado: z.enum(['PENDIENTE', 'LISTA', 'ERROR']),
  /** Motivo del fallo cuando el estado es `ERROR`. */
  error: z.string().nullable(),
});
export type EstadoVistaPrevia = z.infer<typeof EstadoVistaPreviaSchema>;

export const DocumentoSchema = z.object({
  id: z.string().uuid(),
  clienteId: z.string().uuid(),
  tipo: TipoDocumentoSchema,
  /** `null` hasta que el documento se aprueba (spec §2). */
  numeroCorrelativo: z.number().int().positive().nullable(),
  estado: EstadoDocumentoSchema,
});
export type Documento = z.infer<typeof DocumentoSchema>;

/** Fila de la bandeja de aprobación: nombres legibles en lugar de ids. */
export const DocumentoResumenSchema = z.object({
  id: z.string().min(1),
  /** `null` hasta que el documento se aprueba: el número se asigna al aprobar (spec §2). */
  codigo: z.string().min(1).nullable(),
  cliente: z.string().min(1),
  proyecto: z.string().min(1),
  tipo: TipoDocumentoSchema,
  estado: EstadoDocumentoSchema,
  fecha: FechaSchema,
});
export type DocumentoResumen = z.infer<typeof DocumentoResumenSchema>;

export const InsumoUsadoSchema = z.object({
  producto: z.string(),
  lote: z.string(),
  cantidad: z.string(),
  concentracion: z.string(),
});
export type InsumoUsado = z.infer<typeof InsumoUsadoSchema>;

export const PersonalIntervinienteSchema = z.object({
  nombre: z.string(),
  cargo: z.string(),
});
export type PersonalInterviniente = z.infer<typeof PersonalIntervinienteSchema>;

export const DocumentoDetalleSchema = DocumentoResumenSchema.extend({
  diagnostico: z.string(),
  trabajosRealizados: z.string(),
  insumosUsados: z.array(InsumoUsadoSchema),
  personal: z.array(PersonalIntervinienteSchema),
  accionesCorrectivas: z.array(z.string()),
  observaciones: z.string(),
  recomendaciones: z.string(),
  fotos: z.number().int().nonnegative(),
  numeroCertificado: z.string(),
  vencimientoCertificado: z.string(),
  firmaCliente: z.string(),
  /** Sincronización en dos fases (C15): las fotos llegan después que los datos. */
  fotosRecibidas: z.number().int().nonnegative().optional(),
  /** @deprecated Índices de un borrador anterior: la selección vigente es `SeleccionPdfInformeSchema` (ids de evidencias). */
  fotosSeleccionadas: z.array(z.number().int().nonnegative()).optional(),
  comentarioObservacion: z.string().optional(),
  /** Al aprobar (C7, C13, C14). */
  firmaDirector: z.string().optional(),
  generados: z.array(z.string()).optional(),
  anexos: z.array(z.string()).optional(),
});
export type DocumentoDetalle = z.infer<typeof DocumentoDetalleSchema>;
