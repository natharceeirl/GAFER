import { z } from 'zod';
import { TipoServicioSchema } from './servicio';
import { EquipoAgendaSchema, InsumoAgendaSchema } from './visita';

/**
 * Configuración del servicio para reabrir su formulario de corrección: lo autorizado hoy más los insumos y equipos que
 * ya figuran en lo cerrado (aunque ya no estén autorizados), para que lo registrado no se pierda al reenviar.
 */
export const ConfigServicioCorreccionSchema = z.object({
  proyectoId: z.string().uuid(),
  sedeDireccion: z.string(),
  tipoServicio: TipoServicioSchema,
  requiereCertificado: z.boolean(),
  insumosAutorizados: z.array(InsumoAgendaSchema),
  equiposAutorizados: z.array(EquipoAgendaSchema),
  dosisReferencial: z.record(z.string()),
});
export type ConfigServicioCorreccion = z.infer<typeof ConfigServicioCorreccionSchema>;

/**
 * GET /operaciones/inspecciones/:id/datos-correccion — lo que el técnico envió antes de que el Supervisor devolviera
 * la inspección (OBSERVADO), para corregirlo sin volver a llenarlo.
 * - `campo`: último formulario de campo enviado (REGISTRO_SERVICIO_CAMPO) o `null`.
 * - `acta`: última acta DRT enviada (REGISTRO_SERVICIO_DRT), con los datos del mapa de cada estación, o `null`.
 * Ambos van sin los metadatos que agrega la sincronización. Su forma la define la app (son objetos libres aquí).
 */
export const DatosCorreccionSchema = z.object({
  inspeccionId: z.string().uuid(),
  servicioId: z.string().uuid(),
  campo: z.record(z.unknown()).nullable(),
  acta: z.record(z.unknown()).nullable(),
  configServicio: ConfigServicioCorreccionSchema,
});
export type DatosCorreccion = z.infer<typeof DatosCorreccionSchema>;
