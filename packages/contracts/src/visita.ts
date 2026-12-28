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
});
export type UltimaVisitaServicio = z.infer<typeof UltimaVisitaServicioSchema>;

/**
 * Visita de la agenda del técnico: la visita programada más lo del cliente, la sede y el servicio que la app
 * necesita para trabajar sin conexión (GAF-112). La sede es el proyecto; el técnico titular se informa solo por nombre.
 */
export const VisitaAgendaSchema = VisitaProgramadaSchema.extend({
  clienteRazonSocial: z.string(),
  sedeNombre: z.string(),
  sedeDireccion: z.string(),
  /** Código del servicio contratado (DRT, DSF…). */
  servicioTipo: TipoServicioSchema,
  tipoServicio: TipoServicioSchema,
  requiereCertificado: z.boolean(),
  insumosAutorizados: z.array(InsumoAgendaSchema),
  dosisReferencial: z.record(z.string()),
  equiposAutorizados: z.array(EquipoAgendaSchema),
  tecnicoTitularNombre: z.string().nullable(),
  /** Observaciones del servicio contratado (spec §7.3), de solo lectura. Opcional: agendas guardadas antes no la traen. */
  servicioObservaciones: z.string().nullish(),
  ultimaVisita: UltimaVisitaServicioSchema.nullish(),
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
  ultimaVisita: UltimaVisitaServicioSchema.nullish(),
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
  servicios: z.array(ServicioAtencionSchema),
});
export type SedeAtencion = z.infer<typeof SedeAtencionSchema>;

export const SedesActivasResponseSchema = z.object({ sedes: z.array(SedeAtencionSchema) });
export type SedesActivasResponse = z.infer<typeof SedesActivasResponseSchema>;
