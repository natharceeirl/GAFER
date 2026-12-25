import { z } from 'zod';
import { FechaSchema } from './comun';

/**
 * GAF-74 — alertas del panel de control (Administrador y Supervisor). Las calcula el servidor en cada consulta;
 * no se guardan: una alerta aparece y desaparece sola según los datos.
 *
 * Reglas (solo clientes ACTIVO):
 * - CERTIFICADO_POR_VENCER: por cada servicio ACTIVO que requiere certificado y tiene vigencia, el vencimiento es el
 *   ingresado en el certificado emitido para la última inspección cerrada (Spec §4, §7.3); sin certificado, esa
 *   inspección + `vigencia_dias` (misma definición que el resumen de clientes, GAF-71).
 *   Alerta cuando faltan `anticipación` días o menos (incluye los ya vencidos). La anticipación es la de la ficha del
 *   cliente (`camposExtra.anticipacionAlertaDias`, entero positivo); si no la tiene, la del sistema
 *   (`configuracion_sistema.parametros.diasAnticipacionAlertaCertificado`) y, si tampoco existe, 30 días.
 *   Severidad ALTA si ya venció; MEDIA si todavía no.
 * - DOCUMENTO_PENDIENTE: documento en ENVIADO_A_REVISION hace más de 48 horas, contadas desde su última transición a
 *   ese estado (documentos_transiciones). Severidad MEDIA.
 * - CORRECCION_SOLICITADA: última solicitud de corrección del informe (inspecciones_auditoria, SOLICITUD_CORRECCION)
 *   si la inspección sigue CERRADO y el informe no pasó a OBSERVADO después de la solicitud. Severidad MEDIA.
 *   Fecha: la de la solicitud.
 * - CLIENTE_SIN_SERVICIO: 90 días o más desde el último servicio (última inspección cerrada del cliente, GAF-71). Un
 *   cliente que nunca recibió servicio cuenta desde su fecha de alta, para no alertar a un cliente recién registrado.
 *   Severidad BAJA.
 * - ESTACION_AURA_ROJA: estación en aura ROJO en la última visita registrada de su plano (proyecto ACTIVO), con la
 *   misma regla del Mapa Murino (un nivel por visita). Severidad ALTA.
 * - STOCK_BAJO (GAF-79): insumo con stock en o por debajo de su umbral mínimo (las de GET /inventario/alertas).
 *   Severidad ALTA si ya no queda stock (cero o negativo); MEDIA si todavía queda. Fecha: hoy. Un saldo negativo
 *   (STOCK_INSUFICIENTE en inventario) también cae en esta categoría, siempre ALTA, aunque el insumo no tenga umbral.
 * - CONSUMO_SIN_CONVERSION (GAF-78): consumo de una inspección cuya unidad no se pudo convertir a la del insumo y quedó
 *   sin descontar, pendiente de ajuste. Severidad MEDIA. Fecha: cuándo se registró.
 * - EQUIPO_MANTENIMIENTO (spec §7.5, "alerta de mantenimiento programado"): equipo OPERATIVO cuya fecha de próximo
 *   mantenimiento está a la anticipación del sistema o menos (la misma de los certificados, 30 días por defecto),
 *   incluidos los ya vencidos. Los equipos en mantenimiento o fuera de servicio no alertan. Severidad ALTA si ya venció;
 *   MEDIA si todavía no. Fecha: la del próximo mantenimiento.
 */

export const REGLAS_ALERTAS = {
  anticipacionCertificadoPorDefecto: 30,
  horasDocumentoPendiente: 48,
  diasClienteSinServicio: 90,
  claveAnticipacionCliente: 'anticipacionAlertaDias',
  claveAnticipacionSistema: 'diasAnticipacionAlertaCertificado',
} as const;

export const CategoriaAlertaSchema = z.enum([
  'CERTIFICADO_POR_VENCER',
  'DOCUMENTO_PENDIENTE',
  'CORRECCION_SOLICITADA',
  'CLIENTE_SIN_SERVICIO',
  'ESTACION_AURA_ROJA',
  'STOCK_BAJO',
  'CONSUMO_SIN_CONVERSION',
  'EQUIPO_MANTENIMIENTO',
]);
export type CategoriaAlerta = z.infer<typeof CategoriaAlertaSchema>;

export const SeveridadAlertaSchema = z.enum(['ALTA', 'MEDIA', 'BAJA']);
export type SeveridadAlerta = z.infer<typeof SeveridadAlertaSchema>;

const Uuid = z.string().uuid();

/** A qué apunta la alerta, con los ids para enlazar a la ficha del cliente, al documento o al mapa. */
export const EntidadAlertaSchema = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('CLIENTE'),
    clienteId: Uuid,
    codigoCorto: z.string(),
    /** Solo en vencimientos de certificado: el servicio que vence. */
    servicioId: Uuid.nullable(),
    /**
     * Solo en vencimientos de certificado: el certificado de saneamiento emitido para la inspección que vence, si se
     * emitió. Ausente o `null` = no hay certificado emitido que enlazar.
     */
    certificadoId: Uuid.nullable().optional(),
  }),
  z.object({
    tipo: z.literal('DOCUMENTO'),
    documentoId: Uuid,
    /** `null` si el documento aún no se aprueba (el número se asigna al aprobar). */
    codigo: z.string().nullable(),
    clienteId: Uuid,
    codigoCorto: z.string(),
  }),
  z.object({
    tipo: z.literal('ESTACION'),
    estacionId: Uuid,
    numero: z.number().int().positive(),
    planoId: Uuid,
    planoNombre: z.string(),
    proyectoId: Uuid,
    proyectoNombre: z.string(),
    clienteId: Uuid,
    codigoCorto: z.string(),
  }),
  z.object({
    tipo: z.literal('INSUMO'),
    insumoId: Uuid,
    nombreComercial: z.string(),
    /** Solo en consumos sin conversión: la inspección que lo registró. */
    inspeccionId: Uuid.nullable(),
  }),
  z.object({
    tipo: z.literal('EQUIPO'),
    equipoId: Uuid,
    codigoInterno: z.string(),
    nombre: z.string(),
  }),
]);
export type EntidadAlerta = z.infer<typeof EntidadAlertaSchema>;

export const AlertaSchema = z.object({
  /** Estable entre consultas: categoría y entidad. */
  id: z.string().min(1),
  categoria: CategoriaAlertaSchema,
  severidad: SeveridadAlertaSchema,
  entidad: EntidadAlertaSchema,
  mensaje: z.string().min(1),
  /**
   * Fecha de referencia según la categoría, como el vencimiento del certificado, el envío a revisión o la solicitud
   * de corrección del documento.
   */
  fecha: FechaSchema,
});
export type Alerta = z.infer<typeof AlertaSchema>;

export const AlertasResponseSchema = z.object({
  /** Fecha de Lima con que se calcularon las alertas. */
  hoy: FechaSchema,
  anticipacionCertificadoPorDefecto: z.number().int().positive(),
  /** De la más grave a la más leve. */
  alertas: z.array(AlertaSchema),
});
export type AlertasResponse = z.infer<typeof AlertasResponseSchema>;
