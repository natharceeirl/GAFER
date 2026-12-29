import { z } from 'zod';
import { FechaSchema, HoraSchema } from './comun';
import { TipoServicioSchema } from './servicio';

/** Estado de la visita según lo que va llegando desde la app de los técnicos. */
export const EstadoCampoSchema = z.enum(['PENDIENTE', 'EN_CURSO', 'EN_REVISION']);
export type EstadoCampo = z.infer<typeof EstadoCampoSchema>;

/**
 * Spec §8.1 — visita programada. Modelo híbrido (decisión C12): el técnico titular
 * es opcional y solo ordena su agenda; cualquier técnico activo puede atenderla.
 */
export const VisitaProgramadaSchema = z.object({
  id: z.string().uuid(),
  fecha: FechaSchema,
  hora: HoraSchema,
  clienteId: z.string().uuid(),
  proyectoId: z.string().uuid(),
  servicioId: z.string().uuid(),
  tecnicoTitularId: z.string().uuid().nullable(),
  observaciones: z.string(),
  estadoCampo: EstadoCampoSchema,
});
export type VisitaProgramada = z.infer<typeof VisitaProgramadaSchema>;

/** Lote con stock disponible en inventario para sugerir al técnico sin conexión. */
export const LoteDisponibleAgendaSchema = z.object({
  lote: z.string(),
  cantidadDisponible: z.number(),
  unidadMedida: z.string(),
  fechaVencimiento: FechaSchema.nullish(),
});
export type LoteDisponibleAgenda = z.infer<typeof LoteDisponibleAgendaSchema>;

/** Insumo autorizado para el servicio, con los datos que el técnico necesita ver sin conexión. */
export const InsumoAgendaSchema = z.object({
  insumoId: z.string().uuid(),
  nombreComercial: z.string(),
  principioActivo: z.string(),
  /** Dosis del servicio si la tiene; si no, la estándar del insumo. */
  dosisReferencial: z.string(),
  unidadMedida: z.string(),
  /** Registro sanitario DIGESA del catálogo. Opcional: agendas guardadas antes no lo traen. */
  registroDigesa: z.string().optional(),
  /** Concentración del catálogo. Opcional por la misma razón. */
  concentracion: z.string().optional(),
  /** Lotes con stock; vacía si ninguno tiene. Opcional: agendas guardadas antes no la traen. */
  lotesDisponibles: z.array(LoteDisponibleAgendaSchema).optional(),
});
export type InsumoAgenda = z.infer<typeof InsumoAgendaSchema>;

/** Equipo autorizado para el servicio. */
export const EquipoAgendaSchema = z.object({
  id: z.string().uuid(),
  nombre: z.string(),
  codigoInterno: z.string(),
  tipo: z.string(),
});
export type EquipoAgenda = z.infer<typeof EquipoAgendaSchema>;

/** Sugerencias precargables desde la última inspección cerrada del mismo servicio. */
export const UltimaVisitaServicioSchema = z.object({
  fecha: FechaSchema,
  areas: z.string().optional(),
  metodos: z.array(z.string()).default([]),
  equipos: z.array(z.string().uuid()).default([]),
  /** Datos estáticos del detalle previo (DSS/DSF/LRA/LTG), sin capturas ni volumen de solución. */
  detalleServicio: z.record(z.unknown()).optional(),
  /** Contacto del cliente que firmó la conformidad (§8.2). Ausente si no estuvo disponible. */
  contacto: z.object({ nombre: z.string(), cargo: z.string() }).optional(),
  /** Diagnóstico de la visita anterior: casi siempre se repite, el técnico corrige lo que cambió. */
  diagnostico: z
    .object({
      estadoGeneral: z.string().optional(),
      tipoInfestacion: z.string().optional(),
      hallazgos: z.array(z.string()).default([]),
      hallazgosDetalle: z.string().optional(),
      acciones: z.array(z.string()).default([]),
      observaciones: z.array(z.string()).default([]),
      observacionesLibre: z.string().optional(),
      recomendaciones: z.array(z.string()).default([]),
    })
    .optional(),
  /** Lote y vencimiento con que se aplicó cada insumo. */
  insumos: z
    .array(z.object({ insumoId: z.string().uuid(), lote: z.string(), vencimiento: FechaSchema.optional() }))
    .optional(),
  /** Cebo de la visita DRT anterior (formulación y lote principal). */
  cebo: z
    .object({
      tipoCebo: z.string().optional(),
      tipoCeboOtro: z.string().optional(),
      componenteActivo: z.string().optional(),
      cantidadGramos: z.number().nonnegative().optional(),
      lote: z.string(),
      vencimiento: FechaSchema.optional(),
    })
    .optional(),
});
export type UltimaVisitaServicio = z.infer<typeof UltimaVisitaServicioSchema>;

/** Última visita del servicio que el técnico abre (se pide solo para ese servicio, no con todas las sedes). */
export const UltimaVisitaServicioResponseSchema = z.object({ ultimaVisita: UltimaVisitaServicioSchema.nullable() });
export type UltimaVisitaServicioResponse = z.infer<typeof UltimaVisitaServicioResponseSchema>;

/** Superficies del contrato (§7.3) que el formulario de campo precarga. Opcionales: servidores anteriores no las envían. */
const AreasContratoShape = {
  areaTratarM2: z.number().nonnegative().nullish(),
  areaTotalM2: z.number().nonnegative().nullish(),
};

/**
 * Visita de la agenda del técnico: la visita programada más lo del cliente, la sede y el servicio que la app
 * necesita para trabajar sin conexión (GAF-112). La sede es el proyecto; el técnico titular se informa solo por nombre.
 */
/** Contacto por defecto de una sede (con respaldo en el cliente) para precargar la conformidad en la primera visita. */
export const ContactoSedeSchema = z.object({ nombre: z.string(), cargo: z.string() });
export type ContactoSede = z.infer<typeof ContactoSedeSchema>;

export const VisitaAgendaSchema = VisitaProgramadaSchema.extend({
  clienteRazonSocial: z.string(),
  sedeNombre: z.string(),
  sedeDireccion: z.string(),
  /** Código del servicio contratado (DRT, DSF…). */
  servicioTipo: TipoServicioSchema,
  tipoServicio: TipoServicioSchema,
  requiereCertificado: z.boolean(),
  contactoSede: ContactoSedeSchema.nullish(),
  insumosAutorizados: z.array(InsumoAgendaSchema),
  dosisReferencial: z.record(z.string()),
  equiposAutorizados: z.array(EquipoAgendaSchema),
  tecnicoTitularNombre: z.string().nullable(),
  /** Observaciones del servicio contratado (spec §7.3), de solo lectura. Opcional: agendas guardadas antes no la traen. */
  servicioObservaciones: z.string().nullish(),
  ultimaVisita: UltimaVisitaServicioSchema.nullish(),
  ...AreasContratoShape,
});
export type VisitaAgenda = z.infer<typeof VisitaAgendaSchema>;

export const AgendaResponseSchema = z.object({
  fecha: FechaSchema,
  visitas: z.array(VisitaAgendaSchema),
});
export type AgendaResponse = z.infer<typeof AgendaResponseSchema>;

/** Servicio contratado activo de una sede, con lo que el técnico necesita para atenderlo sin visita programada (GAF-113). */
export const ServicioAtencionSchema = z.object({
  servicioId: z.string().uuid(),
  tipoServicio: TipoServicioSchema,
  requiereCertificado: z.boolean(),
  insumosAutorizados: z.array(InsumoAgendaSchema),
  dosisReferencial: z.record(z.string()),
  equiposAutorizados: z.array(EquipoAgendaSchema),
  /** Observaciones del servicio contratado (spec §7.3), de solo lectura. */
  observaciones: z.string().nullish(),
  /** Ya no se envía con las sedes (se pide por servicio); se conserva para leer lo guardado en el teléfono. */
  ultimaVisita: UltimaVisitaServicioSchema.nullish(),
  ...AreasContratoShape,
});
export type ServicioAtencion = z.infer<typeof ServicioAtencionSchema>;

/** Sede activa de un cliente activo con sus servicios atendibles. */
export const SedeAtencionSchema = z.object({
  proyectoId: z.string().uuid(),
  clienteId: z.string().uuid(),
  clienteRazonSocial: z.string(),
  sedeNombre: z.string(),
  sedeDireccion: z.string(),
  distrito: z.string(),
  contactoSede: ContactoSedeSchema.nullish(),
  servicios: z.array(ServicioAtencionSchema),
});
export type SedeAtencion = z.infer<typeof SedeAtencionSchema>;

export const SedesActivasResponseSchema = z.object({ sedes: z.array(SedeAtencionSchema) });
export type SedesActivasResponse = z.infer<typeof SedesActivasResponseSchema>;
