import { z } from 'zod';
import { FechaSchema, HoraSchema, PaginacionQuerySchema } from './comun';
import { TipoServicioSchema } from './servicio';
import { VisitaProgramadaSchema } from './visita';

/**
 * GAF-72 — programación de visitas desde la web (Administrador y Supervisor).
 * El cliente y la sede salen del servicio contratado: no se envían, así nunca quedan desalineados.
 * El técnico titular es opcional y solo ordena su agenda (decisión C12).
 */

const ObservacionesSchema = z
  .string()
  .trim()
  .max(1000, 'Las observaciones admiten como máximo 1000 caracteres')
  .describe('Indicaciones previas para el técnico');

const TitularSchema = z
  .string()
  .uuid()
  .nullable()
  .describe('Técnico titular (técnico operador activo); null o ausente: sin titular, cualquier técnico puede atenderla');

export const VisitaRegistroSchema = z.object({
  servicioId: z.string().uuid().describe('Servicio contratado que se atiende en la visita'),
  fecha: FechaSchema.describe('Fecha calendario en Lima (AAAA-MM-DD); no puede ser pasada'),
  hora: HoraSchema.describe('Hora prevista (HH:mm, 24 horas)'),
  tecnicoTitularId: TitularSchema.optional(),
  observaciones: ObservacionesSchema.optional(),
});
export type VisitaRegistro = z.infer<typeof VisitaRegistroSchema>;

/** Reprogramar (fecha u hora), asignar o quitar el titular, o cambiar las observaciones. Al menos un campo. */
export const VisitaActualizacionSchema = z
  .object({
    fecha: FechaSchema.optional().describe('Nueva fecha (AAAA-MM-DD); no puede ser pasada'),
    hora: HoraSchema.optional().describe('Nueva hora (HH:mm)'),
    tecnicoTitularId: TitularSchema.optional(),
    observaciones: ObservacionesSchema.optional(),
  })
  .refine((cambio) => Object.values(cambio).some((valor) => valor !== undefined), {
    message: 'Indique al menos un cambio: fecha, hora, técnico titular u observaciones',
  });
export type VisitaActualizacion = z.infer<typeof VisitaActualizacionSchema>;

/** Filtros del listado de visitas; los valores llegan como texto en la URL. */
export const VisitasFiltroSchema = PaginacionQuerySchema.omit({ busqueda: true })
  .extend({
    desde: FechaSchema.optional().describe('Desde esta fecha, inclusive (AAAA-MM-DD)'),
    hasta: FechaSchema.optional().describe('Hasta esta fecha, inclusive (AAAA-MM-DD)'),
    servicioId: z.string().uuid().optional().describe('Solo las de este servicio contratado'),
    proyectoId: z.string().uuid().optional().describe('Solo las de esta sede'),
    clienteId: z.string().uuid().optional().describe('Solo las de este cliente'),
    tecnicoTitularId: z.string().uuid().optional().describe('Solo las de este técnico titular'),
    sinTitular: z
      .enum(['true', 'false'])
      .transform((valor) => valor === 'true')
      .optional()
      .describe('true: solo las visitas sin técnico titular'),
  })
  .superRefine((filtro, ctx) => {
    if (filtro.desde && filtro.hasta && filtro.hasta < filtro.desde) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['hasta'], message: 'La fecha final no puede ser anterior a la inicial' });
    }
    if (filtro.tecnicoTitularId && filtro.sinTitular) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sinTitular'], message: 'No se puede pedir un técnico titular y "sin titular" a la vez' });
    }
  });
export type VisitasFiltro = z.infer<typeof VisitasFiltroSchema>;

/**
 * GAF-114 — de dónde salió la visita: PROGRAMADA desde la web, o ATENCION_EN_SEDE si la creó el servidor porque un
 * técnico atendió la sede sin visita programada del servicio ese día (decisión C12). Esta última ya está ejecutada.
 */
export const OrigenVisitaSchema = z.enum(['PROGRAMADA', 'ATENCION_EN_SEDE']);
export type OrigenVisita = z.infer<typeof OrigenVisitaSchema>;

/** Visita del listado de programación, con lo necesario para mostrarla sin otras consultas. */
export const VisitaProgramacionSchema = VisitaProgramadaSchema.extend({
  clienteRazonSocial: z.string(),
  clienteCodigoCorto: z.string(),
  sedeNombre: z.string(),
  servicioTipo: TipoServicioSchema,
  tecnicoTitularNombre: z.string().nullable(),
  /** false si la visita ya tiene una inspección o registro de campo: no se puede reprogramar ni cancelar. */
  editable: z.boolean(),
  origen: OrigenVisitaSchema.describe('PROGRAMADA o ATENCION_EN_SEDE (atención sin programar, ya ejecutada)'),
});
export type VisitaProgramacion = z.infer<typeof VisitaProgramacionSchema>;

export const VisitasPaginaSchema = z.object({
  items: z.array(VisitaProgramacionSchema),
  total: z.number().int().nonnegative(),
});
export type VisitasPagina = z.infer<typeof VisitasPaginaSchema>;

/** Técnico operador activo que puede quedar como titular de una visita. */
export const TecnicoProgramableSchema = z.object({
  id: z.string().uuid(),
  nombreCompleto: z.string(),
});
export type TecnicoProgramable = z.infer<typeof TecnicoProgramableSchema>;

export const TecnicosProgramablesResponseSchema = z.object({ tecnicos: z.array(TecnicoProgramableSchema) });
export type TecnicosProgramablesResponse = z.infer<typeof TecnicosProgramablesResponseSchema>;
