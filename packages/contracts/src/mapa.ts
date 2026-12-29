import { z } from 'zod';
import { FechaSchema } from './comun';
import { ColorAuraSchema, EstacionSchema, TipoDispositivoSchema, TipoEstacionSchema } from './estacion';
import { InspeccionRegistradaSchema } from './inspeccion';

/** Spec Mapas §5.1 — capacidad del mapa de un proyecto. */
export const LIMITES_MAPA = { planosPorProyecto: 20, estacionesPorPlano: 100 } as const;

export const PuntoSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type Punto = z.infer<typeof PuntoSchema>;

/** Terreno de un plano: su contorno y si ya está cerrado. */
export const CrearPlanoSchema = z.object({
  /** Lo genera la app al crear el plano sin señal: reenviar el mismo id no duplica el plano (devuelve el existente). */
  id: z.string().uuid().optional(),
  nombre: z.string().trim().min(1, 'El nombre del plano es obligatorio').max(100, 'El nombre del plano no puede superar 100 caracteres'),
  puntos: z.array(PuntoSchema).max(500, 'El contorno no puede tener más de 500 puntos').default([]),
  cerrado: z.boolean().default(false),
});
export type CrearPlano = z.infer<typeof CrearPlanoSchema>;

/** GAF-101 — imagen de fondo de un plano (plano dibujado en Office o captura satelital). */
export const LIMITES_IMAGEN_PLANO = { maxBytes: 10 * 1024 * 1024 } as const;

export const TipoImagenPlanoSchema = z.enum(['image/png', 'image/jpeg'], {
  errorMap: () => ({ message: 'La imagen del plano debe ser PNG o JPEG' }),
});
export type TipoImagenPlano = z.infer<typeof TipoImagenPlanoSchema>;

/** Pedido de una URL prefirmada para subir la imagen del plano. El servidor elige la clave (nunca reemplaza otra). */
export const SolicitarSubidaImagenPlanoSchema = z.object({
  contentType: TipoImagenPlanoSchema,
  tamanoBytes: z
    .number()
    .int()
    .positive('La imagen está vacía')
    .max(LIMITES_IMAGEN_PLANO.maxBytes, 'La imagen del plano no puede superar 10 MB'),
});
export type SolicitarSubidaImagenPlano = z.infer<typeof SolicitarSubidaImagenPlanoSchema>;

export const SubidaImagenPlanoSchema = z.object({
  key: z.string(),
  uploadUrl: z.string(),
  expiresInSeconds: z.number().int().positive(),
});
export type SubidaImagenPlano = z.infer<typeof SubidaImagenPlanoSchema>;

/** Confirma la imagen ya subida: pasa a ser la imagen vigente del plano (una versión nueva). */
export const ConfirmarImagenPlanoSchema = z.object({
  key: z.string().min(1, 'Indique la clave de la imagen subida'),
});
export type ConfirmarImagenPlano = z.infer<typeof ConfirmarImagenPlanoSchema>;

/** Posición relativa a la imagen: 0 a 1 de izquierda a derecha (x) y de arriba abajo (y). Sobrevive al cambio de tamaño. */
export const PosicionEnImagenSchema = z.object({
  x: z.number().min(0, 'La posición debe estar dentro de la imagen (0 a 1)').max(1, 'La posición debe estar dentro de la imagen (0 a 1)'),
  y: z.number().min(0, 'La posición debe estar dentro de la imagen (0 a 1)').max(1, 'La posición debe estar dentro de la imagen (0 a 1)'),
});
export type PosicionEnImagen = z.infer<typeof PosicionEnImagenSchema>;

export const UbicarEstacionEnImagenSchema = z.object({ posicion: PosicionEnImagenSchema });
export type UbicarEstacionEnImagen = z.infer<typeof UbicarEstacionEnImagenSchema>;

export const UbicacionEnImagenSchema = z.object({
  estacionId: z.string().uuid(),
  posicion: PosicionEnImagenSchema,
});
export type UbicacionEnImagen = z.infer<typeof UbicacionEnImagenSchema>;

/**
 * Ubicación con que se dibuja la estación sobre una versión. `posicionHeredada: true` cuando la estación no se ubicó
 * en esa versión y se toma su lugar en otra (la posterior más cercana o, si no hay, la anterior más cercana).
 */
export const UbicacionResueltaEnImagenSchema = UbicacionEnImagenSchema.extend({
  posicionHeredada: z.boolean().optional(),
});
export type UbicacionResueltaEnImagen = z.infer<typeof UbicacionResueltaEnImagenSchema>;

/**
 * Una versión de la imagen del plano con dónde quedaron sus estaciones. `url` es prefirmada y de vida corta.
 * `vigenteDesde` es el día en que se subió: las visitas desde ese día se ven sobre ella.
 */
export const ImagenDelPlanoSchema = z.object({
  version: z.number().int().positive(),
  url: z.string(),
  contentType: TipoImagenPlanoSchema,
  vigenteDesde: FechaSchema,
  ubicaciones: z.array(UbicacionResueltaEnImagenSchema),
});
export type ImagenDelPlano = z.infer<typeof ImagenDelPlanoSchema>;

export const PlanoSchema = z.object({
  id: z.string().uuid(),
  proyectoId: z.string().uuid(),
  nombre: z.string(),
  puntos: z.array(PuntoSchema),
  cerrado: z.boolean(),
  /** Imagen vigente; sin ella el plano se dibuja sobre la cuadrícula. Opcional: la app guarda planos sin este campo. */
  imagen: ImagenDelPlanoSchema.nullable().optional(),
});
export type Plano = z.infer<typeof PlanoSchema>;

/** La fecha de la inspección la pone el servidor con la de la visita. */
export const InspeccionEntradaSchema = InspeccionRegistradaSchema.omit({ fecha: true });
export type InspeccionEntrada = z.infer<typeof InspeccionEntradaSchema>;

/**
 * Lo que el técnico registra de una estación en una visita (§5.1 a §5.3).
 * - `instalada`: se instala en esta visita; no lleva inspección (el aura se evalúa desde la siguiente visita).
 * - `reubicada`: se movió; `posicion` es donde queda y el servidor guarda de dónde vino (decisión A: conserva su aura).
 * Una estación del plano que no figura en la visita se considera retirada.
 */
export const EstacionVisitaEntradaSchema = z.object({
  estacionId: z.string().uuid('El estacionId debe ser un UUID válido'),
  numero: z.number().int().min(1, 'El número de estación va de 1 a 100').max(LIMITES_MAPA.estacionesPorPlano, 'El número de estación va de 1 a 100'),
  tipoEstacion: TipoEstacionSchema,
  /**
   * GAF-102: tipo de dispositivo; prevalece sobre `tipoEstacion`. Sin él, la estación conserva su tipo si la forma
   * coincide, o toma el de la forma (`resolverTipoDispositivo`).
   */
  tipoDispositivo: TipoDispositivoSchema.optional(),
  posicion: PuntoSchema,
  instalada: z.boolean().default(false),
  reubicada: z.boolean().default(false),
  inspeccion: InspeccionEntradaSchema.nullable().default(null),
});
export type EstacionVisitaEntrada = z.infer<typeof EstacionVisitaEntradaSchema>;

export const RegistrarVisitaMapaSchema = z.object({
  estaciones: z.array(EstacionVisitaEntradaSchema).max(LIMITES_MAPA.estacionesPorPlano, 'Un plano admite hasta 100 estaciones'),
});
export type RegistrarVisitaMapa = z.infer<typeof RegistrarVisitaMapaSchema>;

export const EstacionEnMapaSchema = z.object({
  estacion: EstacionSchema,
  posicion: PuntoSchema,
  reubicadaDesde: PuntoSchema.nullable(),
  instaladaEnVisita: z.boolean(),
  reubicaciones: z.array(FechaSchema),
  historial: z.array(InspeccionRegistradaSchema),
  consumosSeguidos: z.number().int().nonnegative(),
});
export type EstacionEnMapa = z.infer<typeof EstacionEnMapaSchema>;

export const ResumenMapaSchema = z.object({
  estaciones: z.number().int().nonnegative(),
  circulos: z.number().int().nonnegative(),
  cuadrados: z.number().int().nonnegative(),
  icono: z.record(z.number().int().nonnegative()),
  aura: z.record(z.number().int().nonnegative()),
  /** GAF-102: estaciones por tipo de dispositivo y por estado en la visita. Faltan en los reportes congelados antes. */
  porTipo: z.record(z.number().int().nonnegative()).optional(),
  porEstado: z.record(z.number().int().nonnegative()).optional(),
  desde: FechaSchema,
  hasta: FechaSchema,
});
export type ResumenMapa = z.infer<typeof ResumenMapaSchema>;

export const IrradiacionSchema = z.object({
  estacionId: z.string().uuid(),
  posicion: PuntoSchema,
  colorAura: ColorAuraSchema,
  radio: z.number().positive(),
  intensidad: z.number().min(0).max(1),
});
export type Irradiacion = z.infer<typeof IrradiacionSchema>;

/** El mapa de un plano tal como se vio al cierre de una visita. */
export const MapaVisitaSchema = z.object({
  planoId: z.string().uuid(),
  visitaId: z.string().uuid(),
  fecha: FechaSchema,
  estaciones: z.array(EstacionEnMapaSchema),
  resumen: ResumenMapaSchema,
  irradiacion: z.array(IrradiacionSchema),
  /** Imagen con que se ve el plano en esa visita (GAF-101); `null` si el plano no tiene imagen. */
  imagen: ImagenDelPlanoSchema.nullable().optional(),
});
export type MapaVisita = z.infer<typeof MapaVisitaSchema>;

export const VisitaDelPlanoSchema = z.object({
  visitaId: z.string().uuid(),
  fecha: FechaSchema,
  estaciones: z.number().int().nonnegative(),
});
export type VisitaDelPlano = z.infer<typeof VisitaDelPlanoSchema>;

/** GET /mapa-murino/sede-inicial — primera sede (en el orden de las listas) con un plano que tiene estaciones; `null` si no hay. */
export const SedeInicialMapaSchema = z.object({
  sede: z.object({ clienteId: z.string().uuid(), proyectoId: z.string().uuid() }).nullable(),
});
export type SedeInicialMapa = z.infer<typeof SedeInicialMapaSchema>;
