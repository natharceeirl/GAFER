import { z } from 'zod';
import { FechaSchema } from './comun';
import { EstacionSchema } from './estacion';
import { InspeccionRegistradaSchema, PorcentajeConsumoSchema } from './inspeccion';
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

/**
 * Spec §6.2 (tabla resumen por estación): cómo cambió el aura respecto de la visita anterior del plano. El aura sube o
 * baja un nivel por visita (§5.3); `IGUAL` si no cambió (p. ej. ya estaba en ROJO y volvió a consumir, o es nueva).
 */
export const TendenciaAuraSchema = z.enum(['SUBE', 'BAJA', 'IGUAL']);
export type TendenciaAura = z.infer<typeof TendenciaAuraSchema>;

export const EstacionReporteRoedoresSchema = z.object({
  estacion: EstacionSchema,
  posicion: PuntoSchema,
  /** Últimas inspecciones de la estación, de la más antigua a la más reciente. */
  historial: z.array(InspeccionRegistradaSchema).max(HISTORIAL_REPORTE_ROEDORES),
  /** Tendencia del aura respecto de la visita anterior. Falta en los reportes congelados antes de §6.2 completo. */
  tendencia: TendenciaAuraSchema.optional(),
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

const IrradiacionReporteSchema = IrradiacionSchema.extend({ estacionId: z.string().min(1) });

/**
 * Spec §10.2 (mapa murino comparativo): el mismo plano al cierre de la visita anterior en que tuvo registro, para
 * dibujarlo junto al actual. Sin historial (las inspecciones no se repiten aquí) y con la imagen que aplicaba entonces.
 */
export const PlanoAnteriorReporteRoedoresSchema = z.object({
  visitaId: z.string().min(1),
  fecha: FechaSchema,
  estaciones: z.array(z.object({ estacion: EstacionSchema, posicion: PuntoSchema })),
  irradiacion: z.array(IrradiacionReporteSchema),
  imagen: ImagenPlanoReporteRoedoresSchema.nullable(),
});
export type PlanoAnteriorReporteRoedores = z.infer<typeof PlanoAnteriorReporteRoedoresSchema>;

export const PlanoReporteRoedoresSchema = z.object({
  planoId: z.string().min(1),
  nombre: z.string(),
  puntos: z.array(PuntoSchema),
  cerrado: z.boolean(),
  estaciones: z.array(EstacionReporteRoedoresSchema),
  resumen: ResumenMapaSchema,
  irradiacion: z.array(IrradiacionReporteSchema),
  /**
   * Imagen del plano que aplica a la visita; `null` si el plano no tiene imagen. Opcional: los reportes congelados
   * antes de GAF-101 no la traen y se dibujan sobre la cuadrícula.
   */
  imagen: ImagenPlanoReporteRoedoresSchema.nullable().optional(),
  /** El plano en su visita anterior con registro; `null` si esta es la primera. Falta en los reportes anteriores. */
  anterior: PlanoAnteriorReporteRoedoresSchema.nullable().optional(),
});
export type PlanoReporteRoedores = z.infer<typeof PlanoReporteRoedoresSchema>;

/** Visitas (columnas) que muestra la tabla de calor del historial de consumo por estación (§10.2). */
export const COLUMNAS_HISTORIAL_CONSUMO = 6;

/**
 * Celda de la tabla de calor: lo que se vio de la estación en esa visita. `INSTALADA`: se instaló (no se evalúa
 * consumo); `SIN_INSPECCION`: sin acceso o extraviada. En la tabla, `null` = la estación aún no existía (o se retiró).
 */
export const EstadoCeldaConsumoSchema = z.enum(['INSTALADA', 'SIN_CONSUMO', 'CON_CONSUMO', 'SIN_INSPECCION']);
export type EstadoCeldaConsumo = z.infer<typeof EstadoCeldaConsumoSchema>;
export const CeldaHistorialConsumoSchema = z.object({ estado: EstadoCeldaConsumoSchema, porcentaje: PorcentajeConsumoSchema.optional() });
export type CeldaHistorialConsumo = z.infer<typeof CeldaHistorialConsumoSchema>;

export const HistorialConsumoPlanoSchema = z.object({
  planoId: z.string().min(1),
  nombre: z.string(),
  /** Últimas visitas del plano hasta la del reporte, de la más antigua a la más reciente. */
  visitas: z.array(z.object({ visitaId: z.string().min(1), fecha: FechaSchema })).max(COLUMNAS_HISTORIAL_CONSUMO),
  /** Una fila por estación presente al cierre de la visita, con una celda por columna. */
  filas: z.array(
    z.object({ estacionId: z.string().min(1), numero: z.number().int().positive(), celdas: z.array(CeldaHistorialConsumoSchema.nullable()) }),
  ),
});
export type HistorialConsumoPlano = z.infer<typeof HistorialConsumoPlanoSchema>;

const ConteoSchema = z.number().int().nonnegative();

/**
 * Spec §6.2 / §10.2 — estadísticas para el cliente, calculadas solas desde lo registrado en campo (sin ingreso
 * adicional) y congeladas con el reporte: el PDF que se emite al aprobar refleja exactamente lo que se revisó.
 */
export const EstadisticasReporteRoedoresSchema = z.object({
  /** N° de visita del programa: visitas del proyecto con estaciones registradas hasta la del reporte, inclusive. */
  visitaAcumulada: z.number().int().positive(),
  /** Evolución de actividad por visita: estaciones presentes y con consumo al cierre de cada visita del programa. */
  evolucion: z.array(z.object({ visitaId: z.string().min(1), fecha: FechaSchema, estaciones: ConteoSchema, conConsumo: ConteoSchema })),
  historialConsumo: z.array(HistorialConsumoPlanoSchema),
  /** Actividad de la visita por zona (el plano, como "Estaciones por área" del panel): estaciones y con consumo. */
  porZona: z.array(z.object({ zona: z.string(), estaciones: ConteoSchema, conConsumo: ConteoSchema })),
  /**
   * Local de un solo plano: el consumo se reparte por estación (las de mayor consumo y el resto junto, `numero: null`).
   * `peso` es el tamaño de la porción; `porcentajeConsumo`, lo registrado en campo (`null` si no se registró o es el
   * resto). Falta con varios planos y en los reportes congelados antes, que ponían estos porcentajes en `porZona`.
   */
  consumoPorEstacion: z
    .array(
      z.object({
        numero: z.number().int().positive().nullable(),
        estaciones: ConteoSchema,
        peso: z.number().positive(),
        porcentajeConsumo: PorcentajeConsumoSchema.nullable(),
      }),
    )
    .optional(),
  /** Estado actual de todas las estaciones: por estado en la visita, por color del ícono y por color del aura. */
  estadoActual: z.object({ porEstado: z.record(ConteoSchema), icono: z.record(ConteoSchema), aura: z.record(ConteoSchema) }),
  /** Insumos utilizados en la visita: cebo por lote con la cantidad total repuesta en las estaciones. */
  insumos: z.array(
    z.object({
      rodenticida: z.string().min(1),
      lote: z.string().nullable(),
      vencimiento: FechaSchema.nullable(),
      estaciones: ConteoSchema,
      cantidadRepuestaGramos: z.number().nonnegative(),
    }),
  ),
  /** Visitas realizadas vs programadas en el contrato (servicio de la visita); `null` si no se pudo determinar. */
  cumplimiento: z
    .object({
      realizadas: ConteoSchema,
      programadas: ConteoSchema,
      porcentaje: z.number().int().min(0).max(100).nullable(),
      desde: FechaSchema.nullable(),
      hasta: FechaSchema.nullable(),
    })
    .nullable(),
});
export type EstadisticasReporteRoedores = z.infer<typeof EstadisticasReporteRoedoresSchema>;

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
  /**
   * Inspección (acta DRT) de la visita: de ella salen al emitir el PDF los técnicos, la hora, las condiciones, el
   * personal, las observaciones, las fotos y la firma del técnico. `null` si la visita no tiene inspección; falta en los
   * reportes anteriores (se busca por la visita).
   */
  inspeccionId: z.string().uuid().nullable().optional(),
  /** Estadísticas para el cliente (§10.2). Faltan en los reportes congelados antes: el PDF lo indica. */
  estadisticas: EstadisticasReporteRoedoresSchema.optional(),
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
