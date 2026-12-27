import { z } from 'zod';
import { FechaSchema, HoraSchema } from './comun';
import { TipoDispositivoElegibleSchema, TipoEstacionSchema } from './estacion';
import { PuntoSchema } from './mapa';
import { PorcentajeConsumoSchema, EstadoFisicoEstacionSchema, EstadoEstacionPlanillaSchema } from './inspeccion';

/**
 * GAFER — Contrato Acta de Servicio DRT (Desratización / Control de Roedores)
 * Siguiendo el acta oficial en papel entregada por GAFER (GAF-103) y registro por estación (§5.1, GAF-35).
 */

export const ActividadDrtSchema = z.enum([
  'EVALUACION',
  'INSTALACION',
  'MONITOREO',
  'EMERGENCIA',
]);
export type ActividadDrt = z.infer<typeof ActividadDrtSchema>;

export const TipoCeboDrtSchema = z.enum([
  'BLOQUE_5G',
  'BLOQUE_10G',
  'PELLETS',
  'PASTA',
  'LIQUIDO',
  'NINGUNO',
  /** Otra formulación: se describe en `tipoCeboOtro`. */
  'OTRO',
]);
export type TipoCeboDrt = z.infer<typeof TipoCeboDrtSchema>;

export const TipoTrampaDrtSchema = z.enum([
  'MECANICA',
  'PEGATINA',
  'JAULA',
  'NINGUNA',
]);
export type TipoTrampaDrt = z.infer<typeof TipoTrampaDrtSchema>;

export const EspecieRoedorDrtSchema = z.enum([
  'R_RATTUS', // Rata negra / del tejado
  'R_NORVEGICUS', // Rata de alcantarilla / parda
  'MUS_MUSCULUS', // Ratón casero
]);
export type EspecieRoedorDrt = z.infer<typeof EspecieRoedorDrtSchema>;

/**
 * Registro de estación individual (§5.1, GAF-35).
 * - En primera visita (instalación): registra cebo, gramos, lote, vencimiento y estado físico sin evaluar consumo.
 * - En visitas regulares: evalúa consumo Sí/No con porcentaje en pasos de 25, gramos consumidos y reposición.
 */
export const ItemEstacionPlanillaSchema = z.object({
  numero: z.number().int().positive(),
  estado: EstadoEstacionPlanillaSchema,
  consumoGramos: z.number().nonnegative().optional(),
  repuestoGramos: z.number().nonnegative().optional(),
  observaciones: z.string().optional(),
  // Campos por estación §5.1 / GAF-35:
  tipoCebo: z.string().optional(),
  cantidadGramos: z.number().nonnegative().optional(),
  lote: z.string().optional(),
  vencimiento: FechaSchema.optional(),
  huboConsumo: z.boolean().optional(),
  porcentajeConsumo: PorcentajeConsumoSchema.optional(),
  estadoFisico: EstadoFisicoEstacionSchema.optional(),
  /** Spec §5.1 — causa de las malas condiciones (agua, polvo, calor...), del catálogo "Causas de malas condiciones". */
  causaEstadoFisico: z.string().optional(),
  cantidadReposicion: z.number().nonnegative().optional(),
  esInstalacion: z.boolean().optional(),
  // Trabajo colaborativo multi-técnico (§8.2, GAF-37):
  actualizadoEn: z.string().optional(),
  actualizadoPor: z.string().optional(),
  // Ubicación en el Mapa Murino (GAF-62). Lo que no se declara no se envía: el servidor no inventa posiciones.
  planoId: z.string().uuid().optional(),
  posicion: PuntoSchema.optional(),
  tipoEstacion: TipoEstacionSchema.optional(),
  /** GAF-102: tipo de dispositivo que eligió el técnico. Sin él, el mapa conserva el que la estación ya tenía. */
  tipoDispositivo: TipoDispositivoElegibleSchema.optional(),
  retirada: z.boolean().optional(),
});
export type ItemEstacionPlanilla = z.infer<typeof ItemEstacionPlanillaSchema>;

export const FotoEvidenciaDrtSchema = z.object({
  id: z.string().uuid(),
  nombre: z.string(),
  rutaLocalRelativa: z.string(),
  tamanoBytes: z.number().int().positive().max(1024 * 1024, 'La foto no debe superar 1 MB (Decisión C15)'),
  sha256: z.string(),
  mimeType: z.string().default('image/jpeg'),
  capturadaEn: z.string(),
  descripcion: z.string().optional(),
});
export type FotoEvidenciaDrt = z.infer<typeof FotoEvidenciaDrtSchema>;

export const FirmaConformidadDrtSchema = z
  .object({
    personalResponsableNombre: z.string().trim().min(1, 'El nombre del responsable es requerido'),
    personalResponsableCargo: z.string().trim().min(1, 'El cargo del responsable es requerido'),
    clienteConformidadNombre: z.string().optional().default(''),
    clienteConformidadCargo: z.string().optional().default(''),
    fecha: FechaSchema,
    firmaDigitalBase64: z.string().optional(),
    firmaArchivoId: z.string().uuid().optional(),
    firmaRutaLocalRelativa: z.string().min(1).optional(),
    responsableNoDisponible: z.boolean().optional().default(false),
    motivoNoDisponible: z.string().optional(),
    /** Fecha y hora en que firmó el cliente (requisito 18). Opcional: los teléfonos anteriores no la envían. */
    firmadoEn: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.responsableNoDisponible) {
      return;
    }

    if (!data.clienteConformidadNombre || data.clienteConformidadNombre.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['clienteConformidadNombre'],
        message: 'El nombre del contacto del cliente es requerido cuando el responsable está disponible',
      });
    }

    if (!data.clienteConformidadCargo || data.clienteConformidadCargo.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['clienteConformidadCargo'],
        message: 'El cargo del contacto del cliente es requerido cuando el responsable está disponible',
      });
    }

    const tieneFirmaArchivo = Boolean(data.firmaArchivoId && data.firmaRutaLocalRelativa);
    const tieneFirmaBase64 = Boolean(data.firmaDigitalBase64 && data.firmaDigitalBase64.trim().length > 0);
    if (!tieneFirmaArchivo && !tieneFirmaBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['firmaDigitalBase64'],
        message: 'Debe registrar la firma del cliente o marcar que el responsable no estuvo disponible',
      });
    }
  });
export type FirmaConformidadDrt = z.infer<typeof FirmaConformidadDrtSchema>;

/** Lote del cebo de la visita con su vencimiento. El acta real admite hasta dos. */
export const LoteCeboDrtSchema = z.object({
  lote: z.string().trim().min(1, 'Indique el número de lote'),
  vencimiento: FechaSchema.optional(),
});
export type LoteCeboDrt = z.infer<typeof LoteCeboDrtSchema>;

/** Roedores capturados de una especie (requisito 10). */
export const CapturaEspecieDrtSchema = z.object({
  especie: EspecieRoedorDrtSchema,
  cantidad: z.number().int().nonnegative(),
});
export type CapturaEspecieDrt = z.infer<typeof CapturaEspecieDrtSchema>;

const ActaServicioDrtBase = z.object({
  // 1. Datos Generales
  servicioId: z.string().uuid(),
  clienteRazonSocial: z.string().min(1),
  sedeDireccion: z.string().min(1),
  fecha: FechaSchema,
  areaTratadaM2: z.number().nonnegative().nullish(),
  horaInicio: HoraSchema,
  horaTermino: HoraSchema,
  primeraVisita: z.boolean().optional(),
  /** Áreas atendidas en la visita (texto libre de la cabecera). */
  areas: z.string().trim().optional(),

  // 2. Actividad
  actividad: ActividadDrtSchema,

  // 3. Cebos Químicos
  tipoCebo: TipoCeboDrtSchema,
  /** Descripción del cebo cuando `tipoCebo` es OTRO. */
  tipoCeboOtro: z.string().trim().optional(),
  /** Componente (principio) activo del cebo. */
  componenteActivo: z.string().trim().optional(),
  /** Lotes del cebo de la visita con su vencimiento (máximo 2). Ausente en actas anteriores. */
  lotes: z.array(LoteCeboDrtSchema).max(2, 'El acta admite hasta 2 lotes de cebo').optional(),
  cebosInstalados: z.number().int().nonnegative(),
  cebosConsumidos: z.number().int().nonnegative(),
  cebosRepuestos: z.number().int().nonnegative(),

  // 4. Trampas Físicas
  tipoTrampa: TipoTrampaDrtSchema,
  trampasInstaladas: z.number().int().nonnegative(),
  trampasActivadas: z.number().int().nonnegative(),

  // 5. Especies de Roedores
  roedoresDetectados: z.array(EspecieRoedorDrtSchema).default([]),
  /** Cantidad capturada por especie. Complementa `roedoresDetectados`; ausente en actas anteriores. */
  capturasPorEspecie: z.array(CapturaEspecieDrtSchema).optional(),

  // 6. Diagnóstico y Observaciones
  resultadosRecomendaciones: z.string().default(''),
  observacionesCliente: z.string().default(''),

  // 7. Firmas y Conformidad
  firmas: FirmaConformidadDrtSchema,

  // 8. Planilla de Estaciones de Control
  planillaEstaciones: z.array(ItemEstacionPlanillaSchema).default([]),

  // 9. Fotografías de evidencia (§13, C15)
  fotos: z.array(FotoEvidenciaDrtSchema).default([]),

  // 10. Metadatos de Trabajo Colaborativo y Cierre (§8.2, GAF-37)
  actualizadoEn: z.string().optional(),
  actualizadoPor: z.string().optional(),
  cerradaEnRevision: z.boolean().optional(),
  cerradoPor: z.string().optional(),
});

/**
 * Reglas entre campos. Nada se completa por defecto: lo que el técnico no llenó falla la validación
 * en lugar de guardarse como un valor inventado.
 */
export const ActaServicioDrtSchema = ActaServicioDrtBase.superRefine((acta, ctx) => {
  if (acta.horaTermino <= acta.horaInicio) {
    ctx.addIssue({ code: 'custom', path: ['horaTermino'], message: 'La hora de término debe ser posterior a la de inicio' });
  }
  if (acta.cebosConsumidos > acta.cebosInstalados + acta.cebosRepuestos) {
    ctx.addIssue({ code: 'custom', path: ['cebosConsumidos'], message: 'Los cebos consumidos no pueden superar los instalados más los repuestos' });
  }
  if (acta.trampasActivadas > acta.trampasInstaladas) {
    ctx.addIssue({ code: 'custom', path: ['trampasActivadas'], message: 'Las trampas activadas no pueden superar las instaladas' });
  }
  const especies = new Set<string>();
  (acta.capturasPorEspecie ?? []).forEach((c, i) => {
    if (especies.has(c.especie)) {
      ctx.addIssue({ code: 'custom', path: ['capturasPorEspecie', i, 'especie'], message: 'La especie está repetida' });
    }
    especies.add(c.especie);
  });
  // La numeración es por plano: la identidad de una estación es (planoId, número).
  const vistos = new Set<string>();
  acta.planillaEstaciones.forEach((est, i) => {
    const clave = `${est.planoId ?? ''}|${est.numero}`;
    if (vistos.has(clave)) {
      ctx.addIssue({ code: 'custom', path: ['planillaEstaciones', i, 'numero'], message: `La estación ${est.numero} está repetida en el plano` });
    }
    vistos.add(clave);
  });
});
export type ActaServicioDrt = z.infer<typeof ActaServicioDrtSchema>;

/** Campos que el técnico debe elegir o escribir: en el borrador pueden estar vacíos, al finalizar son obligatorios. */
type CamposVaciablesDrt =
  | 'areaTratadaM2'
  | 'actividad'
  | 'tipoCebo'
  | 'cebosInstalados'
  | 'cebosConsumidos'
  | 'cebosRepuestos'
  | 'tipoTrampa'
  | 'trampasInstaladas'
  | 'trampasActivadas';
export type ActaServicioDrtBorrador = Omit<ActaServicioDrt, CamposVaciablesDrt> &
  Partial<Pick<ActaServicioDrt, CamposVaciablesDrt>>;
