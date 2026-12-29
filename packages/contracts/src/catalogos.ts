import { z } from 'zod';
import { EstadoActivoInactivoSchema } from './cliente';
import { DniSchema, FechaSchema, ObservacionesSchema, TelefonoSchema } from './comun';
import { TipoServicioSchema } from './servicio';

export const CodigoCatalogoMantenimientoSchema = z.string().regex(
  /^[A-Z0-9_]{2,40}$/,
  'Use de 2 a 40 caracteres: letras mayúsculas, números o guiones bajos',
);

/** Spec §7.5 — insumos químicos y biológicos. */
export const PresentacionInsumoSchema = z.enum(['LIQUIDO', 'POLVO', 'BLOQUE', 'SOBRE', 'GEL', 'OTRO']);
export type PresentacionInsumo = z.infer<typeof CodigoCatalogoMantenimientoSchema>;

export const UnidadMedidaInsumoSchema = z.enum(['ML', 'L', 'G', 'KG', 'SOBRE', 'BLOQUE', 'UNIDAD']);
export type UnidadMedidaInsumo = z.infer<typeof UnidadMedidaInsumoSchema>;

/**
 * Categoría toxicológica según la clasificación de peligro de la OMS:
 * Ia extremadamente peligroso, Ib altamente peligroso, II moderadamente peligroso, III ligeramente peligroso,
 * U improbable que presente peligro agudo.
 */
export const CategoriaToxicologicaSchema = z.enum(['IA', 'IB', 'II', 'III', 'U']);
export type CategoriaToxicologica = z.infer<typeof CategoriaToxicologicaSchema>;

/** Texto de pantalla y del PDF para cada categoría toxicológica. */
export const ETIQUETAS_CATEGORIA_TOXICOLOGICA: Record<CategoriaToxicologica, string> = {
  IA: 'Ia — Extremadamente peligroso',
  IB: 'Ib — Altamente peligroso',
  II: 'II — Moderadamente peligroso',
  III: 'III — Ligeramente peligroso',
  U: 'U — Improbable que presente peligro agudo',
};

/** Un ingrediente activo del producto con su concentración (una formulación puede tener varios). */
export const IngredienteActivoSchema = z.object({
  nombre: z.string().trim().min(1).describe('Nombre del ingrediente activo'),
  concentracion: z.string().trim().min(1).describe('Concentración del ingrediente activo'),
});
export type IngredienteActivo = z.infer<typeof IngredienteActivoSchema>;

/**
 * Largo máximo de los textos de la ficha técnica que la base guarda como VARCHAR (migración 010). Antídoto y modo de
 * acción son TEXT y no tienen tope.
 */
export const LARGOS_MAXIMOS_FICHA_TECNICA = {
  resolucionRegistro: 150,
  periodoReingreso: 150,
  formulacion: 150,
  grupoQuimico: 150,
  claseUso: 250,
  titularRegistro: 150,
} as const;

const textoFicha = (campo: keyof typeof LARGOS_MAXIMOS_FICHA_TECNICA) =>
  z
    .string()
    .trim()
    .min(1)
    .max(LARGOS_MAXIMOS_FICHA_TECNICA[campo], `Admite hasta ${LARGOS_MAXIMOS_FICHA_TECNICA[campo]} caracteres`);

/**
 * Datos de la ficha técnica y de la autorización sanitaria del insumo. Todos son opcionales: los insumos ya
 * registrados siguen siendo válidos sin ellos. Cada formulación con registro DIGESA propio es un insumo distinto.
 */
const FichaTecnicaInsumoShape = {
  resolucionRegistro: textoFicha('resolucionRegistro').nullish().describe('Resolución que otorga el registro sanitario'),
  fechaVencimientoRegistro: FechaSchema.nullish().describe('Vencimiento del registro sanitario (AAAA-MM-DD); la autorización vale tres años'),
  categoriaToxicologica: CategoriaToxicologicaSchema.nullish().describe('Categoría toxicológica OMS'),
  antidoto: z.string().trim().min(1).nullish().describe('Antídoto o tratamiento médico'),
  periodoReingreso: textoFicha('periodoReingreso').nullish().describe('Período de reingreso al área tratada'),
  ingredientesActivos: z.array(IngredienteActivoSchema).optional().describe('Ingredientes activos con su concentración'),
  formulacion: textoFicha('formulacion').nullish().describe('Formulación (por ejemplo, concentrado emulsionable)'),
  grupoQuimico: textoFicha('grupoQuimico').nullish().describe('Grupo químico'),
  modoAccion: z.string().trim().min(1).nullish().describe('Clasificación del modo de acción (IRAC / RRAC)'),
  claseUso: textoFicha('claseUso').nullish().describe('Clase de uso'),
  titularRegistro: textoFicha('titularRegistro').nullish().describe('Titular del registro sanitario'),
  presentacionesComerciales: z.array(z.string().trim().min(1)).optional().describe('Envases autorizados (por ejemplo, 1 L, 4 L)'),
};

/** Días antes del vencimiento del registro en que el insumo se marca "por vencer". */
export const DIAS_AVISO_VENCIMIENTO_REGISTRO = 90;

export type VigenciaRegistro = 'SIN_FECHA' | 'VIGENTE' | 'POR_VENCER' | 'VENCIDO';

/**
 * Vigencia del registro sanitario a una fecha dada (ambas AAAA-MM-DD). El día del vencimiento el registro todavía
 * vale; desde el día siguiente está vencido.
 */
export function vigenciaRegistro(
  fechaVencimiento: string | null | undefined,
  hoy: string,
  diasAviso: number = DIAS_AVISO_VENCIMIENTO_REGISTRO,
): VigenciaRegistro {
  if (!fechaVencimiento) return 'SIN_FECHA';
  if (fechaVencimiento < hoy) return 'VENCIDO';
  const limite = new Date(`${hoy}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + diasAviso);
  return fechaVencimiento <= limite.toISOString().slice(0, 10) ? 'POR_VENCER' : 'VIGENTE';
}

export const InsumoSchema = z.object({
  id: z.string().uuid(),
  nombreComercial: z.string().min(1).describe('Nombre comercial'),
  principioActivo: z.string().min(1).describe('Principio activo'),
  presentacion: CodigoCatalogoMantenimientoSchema.describe('Código de presentación del producto, fijo o personalizado'),
  unidadMedida: UnidadMedidaInsumoSchema.describe('Unidad de medida del stock y de los consumos'),
  registroDigesa: z.string().min(1).describe('Registro DIGESA oficial'),
  concentracion: z.string().min(1).describe('Concentración'),
  dosisEstandar: z.string().min(1).describe('Dosis estándar'),
  fichaTecnicaKey: z.string().min(1).describe('Clave de la ficha técnica en MinIO S3'),
  hojaMsdsKey: z.string().min(1).describe('Clave de la hoja MSDS en MinIO S3'),
  resolucionKey: z.string().nullish().describe('Clave de la resolución en MinIO S3'),
  proveedor: z.string().nullish().describe('Proveedor'),
  ...FichaTecnicaInsumoShape,
  estado: EstadoActivoInactivoSchema,
  createdAt: z.string().nullish().describe('Fecha y hora de alta (ISO 8601); la envía el API en los listados'),
});
export type Insumo = z.infer<typeof InsumoSchema>;

/**
 * Spec §7.4: la autorización DIGESA (resolución directoral, PDF) es obligatoria en el alta. Los insumos registrados
 * antes de esta regla pueden no tenerla: se siguen leyendo y editando, y la pantalla avisa que falta.
 */
export const InsumoRegistroSchema = InsumoSchema.omit({ id: true, estado: true, createdAt: true }).extend({
  resolucionKey: z.string({ required_error: 'Adjunte la autorización DIGESA (resolución directoral)' })
    .min(1, 'Adjunte la autorización DIGESA (resolución directoral)')
    .describe('Clave en MinIO S3 del PDF de la autorización DIGESA (resolución directoral)'),
});
export type InsumoRegistro = z.infer<typeof InsumoRegistroSchema>;

/** Datos que se pueden corregir de un insumo ya registrado: cualquier subconjunto de los del alta. */
export const InsumoActualizacionSchema = InsumoRegistroSchema.partial();
export type InsumoActualizacion = z.infer<typeof InsumoActualizacionSchema>;

/** Spec §7.5 — equipos operativos; los códigos son los de la base de datos, no las etiquetas de pantalla. */
export const TipoEquipoSchema = z.enum(['FUMIGACION', 'NEBULIZACION', 'ASPERSION', 'LIMPIEZA', 'MEDICION', 'PROTECCION', 'OTRO']);
export type TipoEquipo = z.infer<typeof CodigoCatalogoMantenimientoSchema>;

export const EstadoOperativoEquipoSchema = z.enum(['OPERATIVO', 'MANTENIMIENTO', 'FUERA_SERVICIO']);
export type EstadoOperativoEquipo = z.infer<typeof EstadoOperativoEquipoSchema>;

export const EquipoSchema = z.object({
  id: z.string().uuid(),
  codigoInterno: z.string().min(1).describe('Código único interno GAFER'),
  nombre: z.string().min(1).describe('Nombre del equipo'),
  tipo: CodigoCatalogoMantenimientoSchema.describe('Código de tipo de equipo, fijo o personalizado'),
  marcaModelo: z.string().nullish().describe('Marca y modelo'),
  estadoOperativo: EstadoOperativoEquipoSchema.describe('Estado operativo actual'),
  fechaAdquisicion: FechaSchema.nullish().describe('Fecha de adquisición (AAAA-MM-DD)'),
  ultimoMantenimiento: FechaSchema.nullish().describe('Fecha del último mantenimiento (AAAA-MM-DD)'),
  proximoMantenimiento: FechaSchema.nullish().describe('Fecha del próximo mantenimiento (AAAA-MM-DD)'),
  observaciones: ObservacionesSchema.nullish().describe('Observaciones del equipo (spec §7.5)'),
});
export type Equipo = z.infer<typeof EquipoSchema>;

/** Un equipo nuevo parte como OPERATIVO si el alta no indica otro estado. */
export const EquipoRegistroSchema = EquipoSchema.omit({ id: true }).extend({
  estadoOperativo: EstadoOperativoEquipoSchema.optional().describe('Estado operativo inicial (OPERATIVO si no se indica)'),
});
export type EquipoRegistro = z.infer<typeof EquipoRegistroSchema>;

export const CambioEstadoEquipoSchema = z.object({
  estadoOperativo: EstadoOperativoEquipoSchema.describe('Nuevo estado operativo del equipo'),
});
export type CambioEstadoEquipo = z.infer<typeof CambioEstadoEquipoSchema>;

/** Datos que se pueden actualizar de un equipo ya registrado: cualquier subconjunto de los del alta. */
export const EquipoActualizacionSchema = EquipoRegistroSchema.partial();
export type EquipoActualizacion = z.infer<typeof EquipoActualizacionSchema>;

/** Spec §7.6 — personal técnico y de supervisión. */
export const CargoPersonalSchema = z.enum(['ADMINISTRADOR', 'SUPERVISOR', 'TECNICO_OPERADOR']);
export type CargoPersonal = z.infer<typeof CargoPersonalSchema>;

export const PersonalSchema = z.object({
  id: z.string().uuid(),
  dni: DniSchema.describe('DNI exacto de 8 dígitos'),
  nombres: z.string().min(1).describe('Nombres completos'),
  apellidos: z.string().min(1).describe('Apellidos completos'),
  cargo: CargoPersonalSchema.describe('Cargo del personal'),
  telefono: TelefonoSchema.describe('Teléfono celular'),
  usuario: z.string().nullish().describe('Nombre de usuario'),
  estado: EstadoActivoInactivoSchema,
  createdAt: z.string().nullish().describe('Fecha y hora de alta (ISO 8601); la envía el API en los listados'),
});
export type Personal = z.infer<typeof PersonalSchema>;

export const PersonalRegistroSchema = PersonalSchema.omit({ id: true, estado: true, createdAt: true });
export type PersonalRegistro = z.infer<typeof PersonalRegistroSchema>;

/** Datos que se pueden actualizar de un personal ya registrado: cualquier subconjunto de los del alta. */
export const PersonalActualizacionSchema = PersonalRegistroSchema.partial();
export type PersonalActualizacion = z.infer<typeof PersonalActualizacionSchema>;

/**
 * Spec §7.7 y §13 — catálogos de texto editables desde el panel web. Los seis primeros son los que conoce una app ya
 * instalada; los del formulario de campo (método, estado general, nivel y tipo de infestación, causa de malas
 * condiciones de una estación) se agregaron después y la API solo los entrega a quien los pide (ver
 * `CATALOGOS_TEXTO_LEGADO`). `distritos` es la lista que se ofrece al registrar una sede.
 */
export const CatalogoTextoIdSchema = z.enum([
  'hallazgos',
  'acciones-correctivas',
  'observaciones',
  'recomendaciones',
  'giros',
  'motivos-modificacion',
  'metodos-aplicacion',
  'estados-generales',
  'niveles-infestacion',
  'tipos-infestacion',
  'causas-malas-condiciones',
  'distritos',
]);
export type CatalogoTextoId = z.infer<typeof CatalogoTextoIdSchema>;

/**
 * Spec §7.7 — a qué tipos de servicio aplica un item (hallazgo o acción) y, en una acción correctiva, a qué hallazgos
 * responde. Sin vínculo, el item se ofrece siempre.
 */
export const VinculoItemCatalogoSchema = z.object({
  servicios: z.array(TipoServicioSchema).optional().describe('Tipos de servicio donde se ofrece el item'),
  hallazgos: z.array(z.string().trim().min(1)).optional().describe('Hallazgos a los que responde la acción correctiva'),
});
export type VinculoItemCatalogo = z.infer<typeof VinculoItemCatalogoSchema>;

/** Vínculos por texto del item. */
export const VinculosCatalogoSchema = z.record(VinculoItemCatalogoSchema);
export type VinculosCatalogo = z.infer<typeof VinculosCatalogoSchema>;

export const CatalogoTextoSchema = z.object({
  id: CatalogoTextoIdSchema,
  titulo: z.string().min(1),
  items: z.array(z.string().min(1)),
  /** "Motivos de modificación" lo edita solo el Administrador. */
  soloAdministrador: z.boolean().optional(),
  /** Solo en hallazgos y acciones correctivas (§7.7). */
  vinculos: VinculosCatalogoSchema.optional(),
});
export type CatalogoTexto = z.infer<typeof CatalogoTextoSchema>;

export const CatalogoTextoActualizacionSchema = z.object({
  items: z.array(z.string().min(1)).describe('Lista completa y ordenada de items de texto del catálogo'),
});
export type CatalogoTextoActualizacion = z.infer<typeof CatalogoTextoActualizacionSchema>;

export const AgregarItemCatalogoTextoSchema = z.object({
  item: z.string().min(1).describe('Item de texto a agregar al catálogo'),
});
export type AgregarItemCatalogoTexto = z.infer<typeof AgregarItemCatalogoTextoSchema>;

/** Spec §6.1, §6.2 / Decisión C7 — Director Técnico para estampado automático en PDFs. */
export const DirectorTecnicoSchema = z.object({
  nombre: z.string().min(1).describe('Nombre completo del Director Técnico'),
  cip: z
    .string()
    .regex(/^\d{4,7}$/, 'El CIP debe contener entre 4 y 7 dígitos numéricos')
    .describe('Número de registro CIP (Colegio de Ingenieros del Perú)'),
  firma: z.string().nullable().optional().describe('Firma gráfica en base64 (data URL) o clave de almacenamiento'),
});
export type DirectorTecnico = z.infer<typeof DirectorTecnicoSchema>;

export const ConfiguracionSistemaSchema = z.object({
  id: z.string().default('global'),
  director: DirectorTecnicoSchema.nullable().optional(),
  resolucionSanitaria: z.string().min(1).default('0023-2024-DESA/MINSA'),
  parametros: z.record(z.unknown()).default({}),
  updatedAt: z.string().datetime().optional(),
});
export type ConfiguracionSistema = z.infer<typeof ConfiguracionSistemaSchema>;

export const ConfiguracionSistemaActualizacionSchema = z.object({
  director: DirectorTecnicoSchema.nullable().optional().describe('Datos actualizados del Director Técnico'),
  resolucionSanitaria: z.string().min(1).optional().describe('Resolución sanitaria oficial vigente'),
  parametros: z.record(z.unknown()).optional().describe('Parámetros globales del sistema en formato clave-valor'),
});
export type ConfiguracionSistemaActualizacion = z.infer<typeof ConfiguracionSistemaActualizacionSchema>;
