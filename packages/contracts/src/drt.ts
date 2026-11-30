import { z } from 'zod';
import { FechaSchema, HoraSchema } from './comun';
import { TipoEstacionSchema } from './estacion';
import { PuntoSchema } from './mapa';
import { PorcentajeConsumoSchema, EstadoFisicoEstacionSchema } from './inspeccion';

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

export const EstadoEstacionPlanillaSchema = z.enum([
  'SIN_ACTIVIDAD', // Intacta
  'CON_CONSUMO', // Cebo consumido o trampa con captura
  'SIN_ACCESO', // Obstruida, cerrada con candado o inaccesible (pedido por GAFER)
  'EXTRAVIADA', // Punto desaparecido o destruido (pedido por GAFER)
]);
export type EstadoEstacionPlanilla = z.infer<typeof EstadoEstacionPlanillaSchema>;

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
  cantidadReposicion: z.number().nonnegative().optional(),
  esInstalacion: z.boolean().optional(),
  // Ubicación en el Mapa Murino (GAF-62). Lo que no se declara no se envía: el servidor no inventa posiciones.
  planoId: z.string().uuid().optional(),
  posicion: PuntoSchema.optional(),
  tipoEstacion: TipoEstacionSchema.optional(),
  retirada: z.boolean().optional(),
});
export type ItemEstacionPlanilla = z.infer<typeof ItemEstacionPlanillaSchema>;

export const FirmaConformidadDrtSchema = z.object({
  personalResponsableNombre: z.string().min(1, 'El nombre del responsable es requerido'),
  personalResponsableCargo: z.string().min(1, 'El cargo del responsable es requerido'),
  clienteConformidadNombre: z.string().min(1, 'El nombre del contacto del cliente es requerido'),
  clienteConformidadCargo: z.string().min(1, 'El cargo del contacto del cliente es requerido'),
  fecha: FechaSchema,
  firmaDigitalBase64: z.string().optional(),
});
export type FirmaConformidadDrt = z.infer<typeof FirmaConformidadDrtSchema>;

const ActaServicioDrtBase = z.object({
  // 1. Datos Generales
  servicioId: z.string().uuid(),
  clienteRazonSocial: z.string().min(1),
  sedeDireccion: z.string().min(1),
  fecha: FechaSchema,
  areaTratadaM2: z.number().nonnegative(),
  horaInicio: HoraSchema,
  horaTermino: HoraSchema,
  primeraVisita: z.boolean().optional(),

  // 2. Actividad
  actividad: ActividadDrtSchema,

  // 3. Cebos Químicos
  tipoCebo: TipoCeboDrtSchema,
  cebosInstalados: z.number().int().nonnegative(),
  cebosConsumidos: z.number().int().nonnegative(),
  cebosRepuestos: z.number().int().nonnegative(),

  // 4. Trampas Físicas
  tipoTrampa: TipoTrampaDrtSchema,
  trampasInstaladas: z.number().int().nonnegative(),
  trampasActivadas: z.number().int().nonnegative(),

  // 5. Especies de Roedores
  roedoresDetectados: z.array(EspecieRoedorDrtSchema).default([]),

  // 6. Diagnóstico y Observaciones
  resultadosRecomendaciones: z.string().default(''),
  observacionesCliente: z.string().default(''),

  // 7. Firmas y Conformidad
  firmas: FirmaConformidadDrtSchema,

  // 8. Planilla de Estaciones de Control
  planillaEstaciones: z.array(ItemEstacionPlanillaSchema).default([]),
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
  const vistos = new Set<number>();
  acta.planillaEstaciones.forEach((est, i) => {
    if (vistos.has(est.numero)) {
      ctx.addIssue({ code: 'custom', path: ['planillaEstaciones', i, 'numero'], message: `La estación ${est.numero} está repetida en la planilla` });
    }
    vistos.add(est.numero);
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
