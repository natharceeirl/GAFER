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

/** Insumo autorizado para el servicio, con los datos que el técnico necesita ver sin conexión. */
export const InsumoAgendaSchema = z.object({
  insumoId: z.string().uuid(),
  nombreComercial: z.string(),
  principioActivo: z.string(),
  /** Dosis del servicio si la tiene; si no, la estándar del insumo. */
  dosisReferencial: z.string(),
  unidadMedida: z.string(),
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
});
export type VisitaAgenda = z.infer<typeof VisitaAgendaSchema>;

export const AgendaResponseSchema = z.object({
  fecha: FechaSchema,
  visitas: z.array(VisitaAgendaSchema),
});
export type AgendaResponse = z.infer<typeof AgendaResponseSchema>;
