import { z } from 'zod';
import {
  VinculosCatalogoSchema,
  type CatalogoTexto,
  type CatalogoTextoId,
  type PresentacionInsumo,
  type TipoEquipo,
} from './catalogos';
import type { TipoCeboDrt } from './drt';
import { TipoServicioSchema, type TipoServicio } from './servicio';

/**
 * Spec §4, §7.7 y §13 — lo que el formulario de campo toma del módulo de Mantenimiento en lugar de tenerlo escrito en
 * el código: catálogos de texto, etiquetas de los códigos fijos y campos que agrega el Administrador.
 *
 * Regla de historia (§13): lo que el técnico elige se guarda como texto (o con su etiqueta congelada) en el registro de
 * la inspección. Editar un catálogo cambia lo que se ofrece desde ese momento; los documentos ya registrados conservan
 * el texto original.
 */

// ---------------------------------------------------------------------------------------------------------------------
// Catálogos de texto
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Catálogos que conoce una app instalada antes de este cambio. Esas apps validan la lista completa contra estos seis
 * identificadores, así que la API solo entrega los demás a quien los pide (`?todos=true`).
 */
export const CATALOGOS_TEXTO_LEGADO = [
  'hallazgos',
  'acciones-correctivas',
  'observaciones',
  'recomendaciones',
  'giros',
  'motivos-modificacion',
] as const satisfies readonly CatalogoTextoId[];

export function esCatalogoTextoLegado(id: string): boolean {
  return (CATALOGOS_TEXTO_LEGADO as readonly string[]).includes(id);
}

/** Catálogos del formulario de campo agregados después (texto libre, sin lógica que dependa del valor). */
export type CatalogoTextoFormularioId = Exclude<CatalogoTextoId, (typeof CATALOGOS_TEXTO_LEGADO)[number] | 'distritos'>;

/** Los 29 distritos de la provincia de Arequipa: valores iniciales del catálogo `distritos` (migración 042). */
export const DISTRITOS_AREQUIPA: readonly string[] = [
  'Alto Selva Alegre',
  'Arequipa',
  'Cayma',
  'Cerro Colorado',
  'Characato',
  'Chiguata',
  'Jacobo Hunter',
  'José Luis Bustamante y Rivero',
  'La Joya',
  'Mariano Melgar',
  'Miraflores',
  'Mollebaya',
  'Paucarpata',
  'Pocsi',
  'Polobaya',
  'Quequeña',
  'Sabandía',
  'Sachaca',
  'San Juan de Siguas',
  'San Juan de Tarucani',
  'Santa Isabel de Siguas',
  'Santa Rita de Siguas',
  'Socabaya',
  'Tiabaya',
  'Uchumayo',
  'Vítor',
  'Yanahuara',
  'Yarabamba',
  'Yura',
];

/** Títulos y valores iniciales: los que la app traía escritos, para que nada cambie al migrar. */
export const TITULOS_CATALOGO_TEXTO_FORMULARIO: Record<CatalogoTextoFormularioId, string> = {
  'metodos-aplicacion': 'Métodos de aplicación',
  'estados-generales': 'Estado general del área',
  'niveles-infestacion': 'Niveles de infestación',
  'tipos-infestacion': 'Tipos de infestación',
  'causas-malas-condiciones': 'Causas de malas condiciones de una estación',
};

export const CATALOGOS_TEXTO_DEFECTO: Record<CatalogoTextoFormularioId, string[]> = {
  'metodos-aplicacion': [
    'Aspersión',
    'Nebulización',
    'Atomizado',
    'Pulverización',
    'Termonebulización',
    'Cebado',
    'Fumigación',
    'Gel',
    'Espolvoreo',
    'Vaporización',
    'Aspiración',
    'Lavado y cepillado',
    'Desinfección por cloración',
    'Extracción y limpieza manual',
    'Succión / bombeo',
    'Lavado y desengrase',
  ],
  'estados-generales': ['Bueno', 'Regular', 'Deficiente'],
  'niveles-infestacion': ['Nulo', 'Bajo', 'Moderado', 'Alto'],
  'tipos-infestacion': ['Roedores', 'Insectos rastreros', 'Insectos voladores', 'Aves', 'Microorganismos'],
  'causas-malas-condiciones': ['Agua', 'Polvo', 'Calor'],
};

/** Items de un catálogo de la lista descargada; sin descarga (o sin ese catálogo) el valor inicial. */
export function itemsCatalogoTexto(
  catalogos: readonly Pick<CatalogoTexto, 'id' | 'items'>[] | null | undefined,
  id: CatalogoTextoFormularioId,
): string[] {
  return catalogos?.find((c) => c.id === id)?.items ?? [...CATALOGOS_TEXTO_DEFECTO[id]];
}

/** PUT /mantenimiento/catalogos-texto/:id/vinculos — reemplaza todos los vínculos (hallazgos y acciones correctivas). */
export const VinculosCatalogoActualizacionSchema = z.object({
  vinculos: VinculosCatalogoSchema.describe('Vínculos por texto del item; un item sin vínculo se ofrece en todos los servicios'),
});
export type VinculosCatalogoActualizacion = z.infer<typeof VinculosCatalogoActualizacionSchema>;

/** Catálogos que admiten vínculos (§7.7). */
export const CATALOGOS_CON_VINCULOS = ['hallazgos', 'acciones-correctivas'] as const satisfies readonly CatalogoTextoId[];

type CatalogoConVinculos = Pick<CatalogoTexto, 'items' | 'vinculos'>;

const aplicaAServicio = (servicios: readonly TipoServicio[] | undefined, tipo: TipoServicio) =>
  !servicios || servicios.length === 0 || servicios.includes(tipo);

/** §7.7.1 — hallazgos del tipo de servicio; los que no tienen vínculo se ofrecen siempre. */
export function hallazgosParaServicio(catalogo: CatalogoConVinculos, tipo: TipoServicio): string[] {
  return catalogo.items.filter((item) => aplicaAServicio(catalogo.vinculos?.[item]?.servicios, tipo));
}

/**
 * §4.13, §7.7.2 — acciones correctivas del tipo de servicio. Si el técnico ya marcó hallazgos, una acción vinculada a
 * hallazgos solo se ofrece si responde a alguno de ellos; sin hallazgos marcados no se filtra por hallazgo.
 */
export function accionesParaServicio(
  catalogo: CatalogoConVinculos,
  tipo: TipoServicio,
  hallazgosMarcados: readonly string[],
): string[] {
  return catalogo.items.filter((item) => {
    const vinculo = catalogo.vinculos?.[item];
    if (!aplicaAServicio(vinculo?.servicios, tipo)) return false;
    if (!vinculo?.hallazgos?.length || hallazgosMarcados.length === 0) return true;
    return vinculo.hallazgos.some((h) => hallazgosMarcados.includes(h));
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Etiquetas editables de códigos fijos
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Valores que la base y las reglas de negocio guardan como código (presentación del insumo, tipo de equipo, tipo de
 * cebo). El código no cambia —hay restricciones de base de datos, reglas (cebo OTRO pide descripción, NINGUNO no
 * lleva cebo) y apps instaladas que validan la lista—; lo que se edita es el texto que ve la persona.
 */
export const CatalogoEtiquetasIdSchema = z.enum(['presentaciones-insumo', 'tipos-equipo', 'tipos-cebo']);
export type CatalogoEtiquetasId = z.infer<typeof CatalogoEtiquetasIdSchema>;

/**
 * Catálogos que admiten opciones agregadas por el Administrador. Los tipos de cebo no: la app y el acta validan una
 * lista fija, así que una opción nueva no se podría elegir (para otros cebos está OTRO con su descripción).
 */
export const CatalogoConOpcionesPersonalizadasIdSchema = CatalogoEtiquetasIdSchema.exclude(['tipos-cebo']);

export const OpcionEtiquetadaSchema = z.object({
  codigo: z.string().min(1).describe('Código fijo que guarda la base'),
  etiqueta: z.string().trim().min(1, 'La etiqueta no puede quedar vacía').max(120, 'Máximo 120 caracteres'),
});
export type OpcionEtiquetada = z.infer<typeof OpcionEtiquetadaSchema>;

export const CatalogoEtiquetasSchema = z.object({
  id: CatalogoEtiquetasIdSchema,
  titulo: z.string().min(1),
  opciones: z.array(OpcionEtiquetadaSchema),
});
export type CatalogoEtiquetas = z.infer<typeof CatalogoEtiquetasSchema>;

/** PUT /mantenimiento/etiquetas-catalogo/:id — nuevas etiquetas (y orden) de los códigos existentes. */
export const CatalogoEtiquetasActualizacionSchema = z.object({
  opciones: z.array(OpcionEtiquetadaSchema).min(1).describe('Todos los códigos del catálogo con su etiqueta, en el orden a mostrar'),
});
export type CatalogoEtiquetasActualizacion = z.infer<typeof CatalogoEtiquetasActualizacionSchema>;

const opciones = <C extends string>(pares: Array<[C, string]>): OpcionEtiquetada[] =>
  pares.map(([codigo, etiqueta]) => ({ codigo, etiqueta }));

/** Etiquetas de fábrica: las que mostraban la web y los documentos antes de hacerlas editables. */
export const ETIQUETAS_CODIFICADAS_DEFECTO: Record<CatalogoEtiquetasId, CatalogoEtiquetas> = {
  'presentaciones-insumo': {
    id: 'presentaciones-insumo',
    titulo: 'Presentaciones de insumo',
    opciones: opciones<PresentacionInsumo>([
      ['LIQUIDO', 'Líquido'],
      ['POLVO', 'Polvo'],
      ['BLOQUE', 'Bloque'],
      ['SOBRE', 'Sobre'],
      ['GEL', 'Gel'],
      ['OTRO', 'Otro'],
    ]),
  },
  'tipos-equipo': {
    id: 'tipos-equipo',
    titulo: 'Tipos de equipo',
    opciones: opciones<TipoEquipo>([
      ['FUMIGACION', 'Fumigación'],
      ['NEBULIZACION', 'Nebulización'],
      ['ASPERSION', 'Aspersión'],
      ['LIMPIEZA', 'Limpieza'],
      ['MEDICION', 'Medición'],
      ['PROTECCION', 'Protección'],
      ['OTRO', 'Otro'],
    ]),
  },
  'tipos-cebo': {
    id: 'tipos-cebo',
    titulo: 'Tipos de cebo',
    opciones: opciones<TipoCeboDrt>([
      ['BLOQUE_5G', 'Bloque de 5 g'],
      ['BLOQUE_10G', 'Bloque de 10 g'],
      ['PELLETS', 'Pellets'],
      ['PASTA', 'Pasta'],
      ['LIQUIDO', 'Líquido'],
      ['NINGUNO', 'Ninguno'],
      ['OTRO', 'Otro'],
    ]),
  },
};

/** Etiquetas de los tres catálogos como lista (lo que devuelve la API si la base no tiene filas). */
export const LISTA_ETIQUETAS_CODIFICADAS_DEFECTO: CatalogoEtiquetas[] = CatalogoEtiquetasIdSchema.options.map(
  (id) => ETIQUETAS_CODIFICADAS_DEFECTO[id],
);

/** Opciones vigentes de un catálogo: las descargadas, o las de fábrica si no hay descarga. */
export function opcionesCodificadas(
  catalogos: readonly CatalogoEtiquetas[] | null | undefined,
  id: CatalogoEtiquetasId,
): OpcionEtiquetada[] {
  return catalogos?.find((c) => c.id === id)?.opciones ?? ETIQUETAS_CODIFICADAS_DEFECTO[id].opciones;
}

/** Texto de un código: el editado, el de fábrica o, si nadie lo conoce, el código tal cual. */
export function etiquetaCodificada(
  catalogos: readonly CatalogoEtiquetas[] | null | undefined,
  id: CatalogoEtiquetasId,
  codigo: string,
): string {
  const deCatalogo = catalogos?.find((c) => c.id === id)?.opciones.find((o) => o.codigo === codigo)?.etiqueta;
  return deCatalogo ?? ETIQUETAS_CODIFICADAS_DEFECTO[id].opciones.find((o) => o.codigo === codigo)?.etiqueta ?? codigo;
}

/** Mapa código → etiqueta de todos los catálogos: se congela en el snapshot de la inspección al cerrar (§13). */
export type EtiquetasCongeladas = Partial<Record<CatalogoEtiquetasId, Record<string, string>>>;

export function congelarEtiquetas(catalogos: readonly CatalogoEtiquetas[]): EtiquetasCongeladas {
  return Object.fromEntries(
    catalogos.map((c) => [c.id, Object.fromEntries(c.opciones.map((o) => [o.codigo, o.etiqueta]))]),
  ) as EtiquetasCongeladas;
}

/**
 * Texto de un código en un documento ya registrado: el congelado en su snapshot o, en uno anterior a este cambio, el de
 * fábrica (que era el que se mostraba entonces). Nunca la etiqueta editada después.
 */
export function etiquetaHistorica(
  congeladas: EtiquetasCongeladas | null | undefined,
  id: CatalogoEtiquetasId,
  codigo: string,
): string {
  return congeladas?.[id]?.[codigo] ?? etiquetaCodificada(null, id, codigo);
}

// ---------------------------------------------------------------------------------------------------------------------
// Campos personalizados por bloque (§4.5)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Bloques del formulario de campo (§4) donde el Administrador puede agregar campos. Fotografías no admite campos: su
 * contenido son las fotos.
 */
export const BloqueFormularioSchema = z.enum([
  'IDENTIFICACION',
  'PERSONAL',
  'EQUIPOS',
  'INSUMOS',
  'METODOS',
  'CONDICIONES',
  'DIAGNOSTICO',
  'ACCIONES',
  'OBSERVACIONES',
  'RECOMENDACIONES',
  'CONFORMIDAD',
  'CERTIFICADO',
]);
export type BloqueFormulario = z.infer<typeof BloqueFormularioSchema>;

export const NOMBRES_BLOQUE_FORMULARIO: Record<BloqueFormulario, string> = {
  IDENTIFICACION: 'Identificación',
  PERSONAL: 'Personal',
  EQUIPOS: 'Herramientas y equipos',
  INSUMOS: 'Insumos aplicados',
  METODOS: 'Método de aplicación',
  CONDICIONES: 'Condiciones ambientales',
  DIAGNOSTICO: 'Diagnóstico y hallazgos',
  ACCIONES: 'Acciones correctivas',
  OBSERVACIONES: 'Observaciones técnicas',
  RECOMENDACIONES: 'Recomendaciones',
  CONFORMIDAD: 'Conformidad del cliente',
  CERTIFICADO: 'Certificado',
};

export const TipoCampoPersonalizadoSchema = z.enum(['TEXTO', 'NUMERO', 'SI_NO', 'LISTA']);
export type TipoCampoPersonalizado = z.infer<typeof TipoCampoPersonalizadoSchema>;

export const NOMBRES_TIPO_CAMPO: Record<TipoCampoPersonalizado, string> = {
  TEXTO: 'Texto',
  NUMERO: 'Número',
  SI_NO: 'Sí / No',
  LISTA: 'Lista de opciones',
};

const etiquetaCampo = z.string().trim().min(1, 'Ingrese el nombre del campo').max(120, 'Máximo 120 caracteres');
const opcionesCampo = z.array(z.string().trim().min(1).max(120)).max(50, 'Máximo 50 opciones');

const CampoPersonalizadoShape = {
  tipoServicio: TipoServicioSchema.nullable().describe('Tipo de servicio; null = todos los servicios'),
  bloque: BloqueFormularioSchema.describe('Bloque del formulario donde aparece el campo'),
  etiqueta: etiquetaCampo.describe('Nombre del campo que ve el técnico'),
  tipo: TipoCampoPersonalizadoSchema.describe('Tipo de dato'),
  requerido: z.boolean().describe('El técnico debe llenarlo antes de cerrar'),
  opciones: opcionesCampo.default([]).describe('Opciones de una lista'),
  orden: z.number().int().min(0).max(999).default(0).describe('Orden dentro del bloque'),
};

const listaConOpciones = (c: { tipo?: TipoCampoPersonalizado; opciones?: string[] }) =>
  c.tipo !== 'LISTA' || (c.opciones?.length ?? 0) > 0;
const MENSAJE_LISTA = { message: 'Una lista necesita al menos una opción', path: ['opciones'] };

export const CampoPersonalizadoSchema = z.object({
  id: z.string().uuid(),
  ...CampoPersonalizadoShape,
  activo: z.boolean(),
});
export type CampoPersonalizado = z.infer<typeof CampoPersonalizadoSchema>;

export const CampoPersonalizadoRegistroSchema = z.object(CampoPersonalizadoShape).refine(listaConOpciones, MENSAJE_LISTA);
export type CampoPersonalizadoRegistro = z.infer<typeof CampoPersonalizadoRegistroSchema>;

/** Cambiar la definición no altera inspecciones ya registradas: cada una guarda la etiqueta y el valor de entonces. */
export const CampoPersonalizadoActualizacionSchema = z
  .object({ ...CampoPersonalizadoShape, activo: z.boolean().describe('Inactivo: deja de pedirse en el formulario') })
  .partial()
  .refine((c) => c.tipo === undefined || listaConOpciones(c), MENSAJE_LISTA);
export type CampoPersonalizadoActualizacion = z.infer<typeof CampoPersonalizadoActualizacionSchema>;

/** Campos activos que se piden en un servicio, en el orden del Administrador. */
export function camposAplicables<C extends Pick<CampoPersonalizado, 'tipoServicio' | 'activo' | 'orden'>>(
  campos: readonly C[],
  tipo: TipoServicio,
): C[] {
  return campos
    .filter((c) => c.activo && (c.tipoServicio === null || c.tipoServicio === tipo))
    .sort((a, b) => a.orden - b.orden);
}

export const ValorCampoSchema = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
export type ValorCampo = z.infer<typeof ValorCampoSchema>;

/** Valor registrado en campo, con la definición congelada: así lo guarda el registro de la inspección. */
export const ValorCampoPersonalizadoSchema = z.object({
  campoId: z.string().min(1),
  bloque: BloqueFormularioSchema,
  etiqueta: z.string().min(1),
  tipo: TipoCampoPersonalizadoSchema,
  requerido: z.boolean().optional(),
  opciones: z.array(z.string()).optional(),
  valor: ValorCampoSchema,
});
export type ValorCampoPersonalizado = z.infer<typeof ValorCampoPersonalizadoSchema>;

/** ¿Falta un valor obligatorio? Un "No" es una respuesta; un texto en blanco no. */
export function faltaValorCampo(c: { requerido?: boolean; tipo: TipoCampoPersonalizado; valor: ValorCampo | undefined }): boolean {
  if (!c.requerido) return false;
  if (c.valor === null || c.valor === undefined) return true;
  if (typeof c.valor === 'string') return c.valor.trim() === '';
  return false;
}

/** Valor para mostrar en la web y el PDF. */
export function textoValorCampo(valor: ValorCampo | undefined): string {
  if (valor === true) return 'Sí';
  if (valor === false) return 'No';
  if (valor === null || valor === undefined) return '';
  return String(valor).trim();
}

/** Campo personalizado tal como lo muestran el contenido del informe y el PDF. */
export const CampoPersonalizadoInformeSchema = z.object({
  bloque: BloqueFormularioSchema,
  etiqueta: z.string(),
  valor: z.string(),
});
export type CampoPersonalizadoInforme = z.infer<typeof CampoPersonalizadoInformeSchema>;

/** Hallazgo asociado a una zona o área (§4.12). */
export const HallazgoZonaSchema = z.object({ hallazgo: z.string(), zona: z.string() });
export type HallazgoZona = z.infer<typeof HallazgoZonaSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Configuración que descarga la app
// ---------------------------------------------------------------------------------------------------------------------

/**
 * GET /mantenimiento/configuracion-formulario — lo que la app guarda para armar el formulario sin señal: etiquetas de
 * los códigos fijos y campos personalizados activos. Los catálogos de texto se descargan aparte.
 */
export const ConfiguracionFormularioSchema = z.object({
  etiquetas: z.array(CatalogoEtiquetasSchema),
  camposPersonalizados: z.array(CampoPersonalizadoSchema),
});
export type ConfiguracionFormulario = z.infer<typeof ConfiguracionFormularioSchema>;
