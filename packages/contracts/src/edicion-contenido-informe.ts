import { z } from 'zod';
import { FechaSchema } from './comun';

/**
 * Corrección del contenido de un informe antes de aprobarlo (Spec §4, §8.3): el Administrador o el Supervisor
 * complementa o corrige lo registrado en campo mientras el informe está cerrado, en revisión u observado. Las reglas son
 * las del formulario de campo de la app.
 */

/**
 * Valores iniciales de los catálogos "Estado general del área" y "Niveles de infestación". Las opciones vigentes se
 * editan en Mantenimiento (§13): ver `CATALOGOS_TEXTO_DEFECTO`.
 */
export const ESTADOS_GENERALES_AREA = ['Bueno', 'Regular', 'Deficiente'] as const;
export const NIVELES_INFESTACION = ['Nulo', 'Bajo', 'Moderado', 'Alto'] as const;

/** Estados del documento en los que se puede corregir su contenido. */
export const ESTADOS_DOCUMENTO_CORREGIBLES = ['CERRADO', 'ENVIADO_A_REVISION', 'OBSERVADO'] as const;

const MAX_ITEMS = 50;

const textoCorto = z.string().trim().min(1, 'No puede quedar vacío').max(300, 'Máximo 300 caracteres');
const textoLibre = z.string().trim().max(2000, 'Máximo 2000 caracteres');
const textoOpcional = z.string().trim().max(300, 'Máximo 300 caracteres').nullable()
  .transform((v) => (v === '' ? null : v));
const textos = z.array(textoCorto).max(MAX_ITEMS, `Máximo ${MAX_ITEMS} elementos`);

/** Número escrito como texto (como lo guarda la app) dentro de un rango; vacío = no se registró. */
function medida(minimo: number, maximo: number, mensaje: string) {
  return z.string().trim().nullable()
    .transform((v) => (v === '' ? null : v))
    .refine((v) => v === null || (/^-?\d+(\.\d+)?$/.test(v) && Number(v) >= minimo && Number(v) <= maximo), mensaje);
}

export const CondicionesAmbientalesSchema = z.object({
  temperatura: medida(-20, 60, 'La temperatura debe estar entre -20 y 60 °C'),
  humedad: medida(0, 100, 'La humedad debe estar entre 0 y 100 %'),
  viento: medida(0, 200, 'El viento debe estar entre 0 y 200 km/h'),
});

/** Texto elegido de un catálogo editable: el servidor comprueba que exista en el catálogo vigente (o que no cambió). */
const opcionCatalogo = (mensaje: string) =>
  z.string({ required_error: mensaje, invalid_type_error: mensaje }).trim().min(1, mensaje).max(300, 'Máximo 300 caracteres');

export const DiagnosticoCorregidoSchema = z.object({
  estadoGeneral: opcionCatalogo('Seleccione el estado general del área'),
  nivelInfestacion: opcionCatalogo('Seleccione el nivel de infestación'),
  /** §4.12 — opcional; vacío = no se registró. */
  tipoInfestacion: textoOpcional.optional(),
  hallazgos: textos,
  detalle: textoLibre.nullable().transform((v) => (v === '' ? null : v)),
});

/** Insumo aplicado: el producto se elige entre los autorizados del servicio; lo demás es lo registrado en campo. */
export const InsumoCorregidoSchema = z.object({
  insumoId: z.string().uuid('Elija un insumo autorizado del servicio'),
  lote: textoCorto.max(60, 'Máximo 60 caracteres'),
  vencimiento: FechaSchema,
  cantidad: z.number({ invalid_type_error: 'Ingrese una cantidad mayor a 0' }).finite()
    .gt(0, 'Ingrese una cantidad mayor a 0').max(100_000, 'La cantidad es demasiado grande'),
  concentracion: textoOpcional,
  dosis: textoOpcional,
  zonas: textoCorto,
});

/** Integrante: del personal activo (`personalId`) o uno ya registrado en el informe (`actual`: su posición). */
export const PersonalCorregidoSchema = z.union([
  z.object({ personalId: z.string().uuid() }).strict(),
  z.object({ actual: z.number().int().min(0) }).strict(),
]);

export const CambiosContenidoInformeSchema = z.object({
  areas: textoOpcional,
  metodos: textos,
  condicionesAmbientales: CondicionesAmbientalesSchema,
  diagnostico: DiagnosticoCorregidoSchema,
  accionesCorrectivas: textos,
  observaciones: textos,
  recomendaciones: textos,
  insumos: z.array(InsumoCorregidoSchema).max(MAX_ITEMS),
  /** Equipos: del equipamiento asignado al servicio o ya registrados en el informe. */
  equipos: z.array(z.object({ equipoId: z.string().uuid() }).strict()).max(MAX_ITEMS),
  personal: z.array(PersonalCorregidoSchema).min(1, 'Debe quedar al menos un integrante del personal').max(MAX_ITEMS),
}).partial().strict();
export type CambiosContenidoInforme = z.infer<typeof CambiosContenidoInformeSchema>;

/** PUT /documentos/:id/contenido — `version` es la leída: si otra persona guardó antes, responde 409. */
export const CorreccionContenidoInformeSchema = z.object({
  version: z.number().int().min(0),
  cambios: CambiosContenidoInformeSchema,
  claveConfirmacion: z.string().min(1).optional(),
});
export type CorreccionContenidoInforme = z.infer<typeof CorreccionContenidoInformeSchema>;

const texto = z.string().nullable();

/** Valores vigentes de lo que se puede corregir (con las correcciones ya aplicadas). */
export const ContenidoEditableInformeSchema = z.object({
  areas: texto,
  metodos: z.array(z.string()),
  condicionesAmbientales: z.object({ temperatura: texto, humedad: texto, viento: texto }),
  diagnostico: z.object({
    estadoGeneral: texto,
    nivelInfestacion: texto,
    tipoInfestacion: texto.optional(),
    hallazgos: z.array(z.string()),
    detalle: texto,
  }),
  accionesCorrectivas: z.array(z.string()),
  observaciones: z.array(z.string()),
  recomendaciones: z.array(z.string()),
  insumos: z.array(z.object({
    insumoId: texto,
    nombre: texto,
    lote: texto,
    vencimiento: texto,
    cantidad: z.number().nullable(),
    unidad: texto,
    concentracion: texto,
    dosis: texto,
    zonas: texto,
  })),
  equipos: z.array(z.object({ equipoId: texto, nombre: z.string() })),
  personal: z.array(z.object({ personalId: texto, nombre: z.string(), cargo: texto })),
});
export type ContenidoEditableInforme = z.infer<typeof ContenidoEditableInformeSchema>;

/** Una corrección registrada en la auditoría: un campo, su valor anterior y el nuevo. */
export const CorreccionRegistradaSchema = z.object({
  campo: z.string(),
  anterior: z.unknown(),
  nuevo: z.unknown(),
  actorUsuario: z.string(),
  actorRol: z.string(),
  /** ISO 8601 */
  fecha: z.string(),
  /** Administrador que reabrió el informe aprobado, si la corrección se hizo tras esa reapertura. */
  autorizadoPor: z.object({ usuario: z.string(), rol: z.string() }).nullable(),
});
export type CorreccionRegistrada = z.infer<typeof CorreccionRegistradaSchema>;

/** GET /documentos/:id/contenido/edicion */
export const EdicionContenidoInformeSchema = z.object({
  version: z.number().int().min(0),
  editable: z.boolean(),
  motivoNoEditable: z.string().nullable(),
  valores: ContenidoEditableInformeSchema,
  opciones: z.object({
    /** Opciones vigentes de los catálogos editables (§13); ausentes si el servidor es anterior. */
    metodos: z.array(z.string()).optional(),
    estadosGenerales: z.array(z.string()).optional(),
    nivelesInfestacion: z.array(z.string()).optional(),
    tiposInfestacion: z.array(z.string()).optional(),
    hallazgos: z.array(z.string()).optional(),
    accionesCorrectivas: z.array(z.string()).optional(),
    observaciones: z.array(z.string()).optional(),
    recomendaciones: z.array(z.string()).optional(),
    insumos: z.array(z.object({ id: z.string(), nombre: z.string(), unidad: texto, concentracion: texto })),
    equipos: z.array(z.object({ id: z.string(), nombre: z.string() })),
    personal: z.array(z.object({ id: z.string(), nombre: z.string(), cargo: texto })),
  }),
  /** De la más reciente a la más antigua. */
  correcciones: z.array(CorreccionRegistradaSchema),
});
export type EdicionContenidoInforme = z.infer<typeof EdicionContenidoInformeSchema>;
