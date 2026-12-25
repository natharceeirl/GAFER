import { z } from 'zod';
import { FechaSchema } from './comun';
import { EstacionSchema } from './estacion';
import { InspeccionRegistradaSchema } from './inspeccion';
import { IrradiacionSchema, PosicionEnImagenSchema, PuntoSchema, ResumenMapaSchema, TipoImagenPlanoSchema } from './mapa';

/**
 * Reporte de Inspección de Roedores (GAF-63): documento REPORTE de un proyecto al cierre de una visita, con el mapa
 * murino de cada plano, el mapa de calor (aura de las últimas 4 inspecciones con irradiación), el resumen y el
 * historial de consumo de cada estación.
 */

/** Inspecciones por estación que lleva el historial de consumo del reporte. */
export const HISTORIAL_REPORTE_ROEDORES = 4;

/** Cuerpo de `POST /documentos/reportes-roedores`. Sin `visitaId` se usa la última visita con registro de estaciones. */
export const CrearReporteRoedoresSchema = z.object({
  proyectoId: z
    .string({ required_error: 'El campo proyectoId es obligatorio', invalid_type_error: 'El campo proyectoId es obligatorio' })
    .uuid('El proyectoId debe ser un UUID válido')
    .describe('Proyecto (sede) del reporte'),
  visitaId: z
    .string({ invalid_type_error: 'El visitaId debe ser un UUID válido' })
    .uuid('El visitaId debe ser un UUID válido')
    .optional()
    .describe('Visita al cierre de la cual se toma el mapa; si se omite, la última visita del proyecto con estaciones registradas'),
  incluirAura: z
    .boolean({ invalid_type_error: 'El campo incluirAura debe ser verdadero o falso' })
    .optional()
    .describe('GAF-102: si el reporte dibuja el aura (tendencia de consumo) además del tipo y el estado. Por defecto, sí'),
});
export type CrearReporteRoedores = z.infer<typeof CrearReporteRoedoresSchema>;

export const EstacionReporteRoedoresSchema = z.object({
  estacion: EstacionSchema,
  posicion: PuntoSchema,
  /** Últimas inspecciones de la estación, de la más antigua a la más reciente. */
  historial: z.array(InspeccionRegistradaSchema).max(HISTORIAL_REPORTE_ROEDORES),
});
export type EstacionReporteRoedores = z.infer<typeof EstacionReporteRoedoresSchema>;

/**
 * Imagen de fondo del plano (GAF-101) con que se ve la visita del reporte, congelada al crearlo: la versión (inmutable)
 * y dónde quedó cada estación sobre ella (0 a 1). Las ubicaciones se copian porque la versión vigente todavía admite
 * mover estaciones; así el reporte emitido no cambia aunque luego se muevan o se reemplace la imagen.
 */
export const ImagenPlanoReporteRoedoresSchema = z.object({
  version: z.number().int().positive(),
  /** Clave del archivo en el almacenamiento: el worker lee de ahí los bytes al armar el PDF. */
  storageKey: z.string().min(1),
  contentType: TipoImagenPlanoSchema,
  vigenteDesde: FechaSchema,
  /** Estaciones del reporte ubicadas sobre la imagen; las que no figuran se listan como "sin ubicar en la imagen". */
  ubicaciones: z.array(z.object({ estacionId: z.string().min(1), posicion: PosicionEnImagenSchema })),
});
export type ImagenPlanoReporteRoedores = z.infer<typeof ImagenPlanoReporteRoedoresSchema>;

export const PlanoReporteRoedoresSchema = z.object({
  planoId: z.string().min(1),
  nombre: z.string(),
  puntos: z.array(PuntoSchema),
  cerrado: z.boolean(),
  estaciones: z.array(EstacionReporteRoedoresSchema),
  resumen: ResumenMapaSchema,
  irradiacion: z.array(IrradiacionSchema.extend({ estacionId: z.string().min(1) })),
  /**
   * Imagen del plano que aplica a la visita; `null` si el plano no tiene imagen. Opcional: los reportes congelados
   * antes de GAF-101 no la traen y se dibujan sobre la cuadrícula.
   */
  imagen: ImagenPlanoReporteRoedoresSchema.nullable().optional(),
});
export type PlanoReporteRoedores = z.infer<typeof PlanoReporteRoedoresSchema>;

/**
 * Datos del reporte, congelados al crearlo: el PDF se arma con esto y no con el mapa vivo, así que corregir después
 * una visita no cambia un reporte ya emitido. Es el mismo cálculo que muestra el mapa web para esa visita.
 */
export const ReporteRoedoresSchema = z.object({
  version: z.literal(1),
  proyectoId: z.string().min(1),
  visitaId: z.string().min(1),
  fechaVisita: FechaSchema,
  /** Período de la data del aura: de la visita más antigua considerada en algún plano a la visita del reporte. */
  periodo: z.object({ desde: FechaSchema, hasta: FechaSchema }),
  planos: z.array(PlanoReporteRoedoresSchema).min(1),
  /** Planos del proyecto sin estaciones registradas en la visita: el reporte los nombra, no los dibuja. */
  planosSinRegistro: z.array(z.string()),
  /**
   * GAF-102: cómo se dibujan las estaciones, congelado al crear el reporte. `TIPO_Y_ESTADO` es la leyenda de GAFER
   * (triángulo por tipo de dispositivo y círculo por estado); `aura` dice si además se dibuja el aura. Los reportes
   * congelados antes no lo traen y se dibujan como entonces (forma por tipo de estación, borde por consumo y aura).
   */
  presentacion: z.object({ marcador: z.literal('TIPO_Y_ESTADO'), aura: z.boolean() }).optional(),
});
export type PresentacionReporteRoedores = NonNullable<z.infer<typeof ReporteRoedoresSchema>['presentacion']>;
export type ReporteRoedores = z.infer<typeof ReporteRoedoresSchema>;

export const ReporteRoedoresCreadoSchema = z.object({
  id: z.string().uuid(),
  /** El reporte nace en revisión: código y número son `null` hasta que se aprueba (spec §2). */
  codigo: z.string().min(1).nullable(),
  numeroCorrelativo: z.number().int().positive().nullable(),
  estado: z.string(),
  visitaId: z.string().min(1),
  fechaVisita: FechaSchema,
});
export type ReporteRoedoresCreado = z.infer<typeof ReporteRoedoresCreadoSchema>;
