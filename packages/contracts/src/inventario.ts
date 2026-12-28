import { z } from 'zod';
import { FechaSchema } from './comun';
import { UnidadMedidaInsumoSchema } from './catalogos';

/**
 * Fase 5 — inventario de insumos (GAF-78, GAF-79, GAF-80).
 * El stock de cada insumo es la suma de sus movimientos (kardex, solo se agregan filas) y se expresa en la unidad de
 * medida del insumo. Las entradas las registra el Administrador (decisión C5); el cierre de cada inspección descuenta
 * lo consumido en campo.
 */

/** Tope compatible con NUMERIC(14, 3). */
export const CANTIDAD_STOCK_MAXIMA = 99_999_999_999.999;

function tieneComoMuchoTresDecimales(valor: number): boolean {
  return Number(valor.toFixed(3)) === valor;
}

const CantidadSchema = z
  .number()
  .max(CANTIDAD_STOCK_MAXIMA, 'La cantidad excede el máximo permitido')
  .refine(tieneComoMuchoTresDecimales, 'La cantidad admite como máximo 3 decimales');

/** Entrada de stock (compra o ingreso a almacén). La cantidad va en la unidad de medida del insumo. */
export const EntradaStockSchema = z.object({
  insumoId: z.string().uuid().describe('Insumo del catálogo que ingresa'),
  lote: z
    .string()
    .trim()
    .min(1, 'Indique el lote')
    .max(60, 'El lote admite como máximo 60 caracteres')
    .transform((valor) => valor.toUpperCase())
    .describe('Lote del fabricante; se guarda en mayúsculas'),
  cantidad: CantidadSchema.refine((valor) => valor > 0, 'Ingrese una cantidad mayor a 0').describe(
    'Cantidad que ingresa, en la unidad de medida del insumo',
  ),
  fecha: FechaSchema.describe('Fecha de ingreso (AAAA-MM-DD)'),
  // Obligatoria en las entradas nuevas, como en la web. Los movimientos anteriores (y los consumos) pueden no tenerla.
  fechaVencimiento: FechaSchema.describe('Fecha de vencimiento del lote (AAAA-MM-DD)'),
  proveedor: z
    .string()
    .trim()
    .min(1, 'Indique el proveedor')
    .max(150, 'El proveedor admite como máximo 150 caracteres')
    .describe('Proveedor de la compra'),
});
export type EntradaStock = z.infer<typeof EntradaStockSchema>;

/** Umbral mínimo de un insumo: al llegar a él (o bajar de él) se genera la alerta de stock bajo. null lo quita. */
export const UmbralStockSchema = z.object({
  umbralMinimo: CantidadSchema.refine((valor) => valor >= 0, 'El umbral no puede ser negativo')
    .nullable()
    .describe('Cantidad mínima en la unidad de medida del insumo; null: sin umbral'),
});
export type UmbralStock = z.infer<typeof UmbralStockSchema>;

/** Saldo disponible por lote activo de un insumo en almacén. */
export const LoteStockInsumoSchema = z.object({
  lote: z.string(),
  cantidadDisponible: z.number(),
  fechaVencimiento: FechaSchema.nullable(),
});
export type LoteStockInsumo = z.infer<typeof LoteStockInsumoSchema>;

/**
 * Stock disponible de un insumo. Puede ser negativo: el cierre de un servicio nunca se bloquea por falta de stock (el
 * producto ya se aplicó en campo). Un saldo negativo no es un stock normal: es stock insuficiente, con entradas sin
 * registrar, y se informa como tal (`stockInsuficiente` y la alerta STOCK_INSUFICIENTE).
 */
export const StockInsumoSchema = z.object({
  insumoId: z.string().uuid(),
  nombreComercial: z.string(),
  unidadMedida: UnidadMedidaInsumoSchema,
  cantidadDisponible: z.number(),
  umbralMinimo: z.number().nullable(),
  bajoUmbral: z.boolean().describe('true si hay umbral y la cantidad disponible es igual o menor'),
  stockInsuficiente: z.boolean().describe('true si la cantidad disponible es negativa: faltan entradas por registrar'),
  ultimoMovimiento: z.string().nullable().describe('Fecha y hora del último movimiento (ISO 8601)'),
  lotes: z.array(LoteStockInsumoSchema).optional(),
});
export type StockInsumo = z.infer<typeof StockInsumoSchema>;

export const StockInventarioResponseSchema = z.object({ items: z.array(StockInsumoSchema) });
export type StockInventarioResponse = z.infer<typeof StockInventarioResponseSchema>;

/**
 * ENTRADA: ingreso registrado por el Administrador. CONSUMO: descuento al cerrar una inspección.
 * AJUSTE_CONSUMO: diferencia al volver a cerrar una inspección observada. AJUSTE: corrección manual (reservado).
 */
export const TipoMovimientoInventarioSchema = z.enum(['ENTRADA', 'CONSUMO', 'AJUSTE_CONSUMO', 'AJUSTE']);
export type TipoMovimientoInventario = z.infer<typeof TipoMovimientoInventarioSchema>;

export const MovimientoInventarioSchema = z.object({
  id: z.string().uuid(),
  insumoId: z.string().uuid(),
  tipo: TipoMovimientoInventarioSchema,
  cantidad: z.number().describe('Con signo, en la unidad de medida del insumo: positiva suma, negativa descuenta'),
  unidad: UnidadMedidaInsumoSchema,
  cantidadRegistrada: z.number().nullable().describe('Cantidad tal como se registró (antes de convertir)'),
  unidadRegistrada: z.string().nullable(),
  lote: z.string().nullable(),
  proveedor: z.string().nullable(),
  fecha: z.string().describe('Fecha del movimiento (AAAA-MM-DD)'),
  fechaVencimiento: FechaSchema.nullish(),
  inspeccionId: z.string().uuid().nullable(),
  actorUsuario: z.string().nullable(),
  createdAt: z.string(),
});
export type MovimientoInventario = z.infer<typeof MovimientoInventarioSchema>;

export const MovimientosFiltroSchema = z.object({
  insumoId: z.string().uuid().optional().describe('Solo los movimientos de este insumo'),
  tipo: TipoMovimientoInventarioSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50).describe('Máximo de movimientos (más recientes primero)'),
});
export type MovimientosFiltro = z.infer<typeof MovimientosFiltroSchema>;

export const MovimientosInventarioResponseSchema = z.object({ items: z.array(MovimientoInventarioSchema) });
export type MovimientosInventarioResponse = z.infer<typeof MovimientosInventarioResponseSchema>;

const AlertaBaseSchema = z.object({
  insumoId: z.string().uuid(),
  nombreComercial: z.string(),
  unidadMedida: UnidadMedidaInsumoSchema,
});

/** Stock en o por debajo del umbral mínimo. Desaparece cuando una entrada lo vuelve a superar. */
export const AlertaStockBajoSchema = AlertaBaseSchema.extend({
  tipo: z.literal('STOCK_BAJO'),
  cantidadDisponible: z.number(),
  umbralMinimo: z.number(),
});

/**
 * Saldo negativo: se consumió más de lo que entró (entradas sin registrar). Se informa siempre, tenga o no umbral, y en
 * su lugar no se emite STOCK_BAJO. `faltante` es lo que falta registrar, en la unidad del insumo. Desaparece cuando una
 * entrada deja el saldo en cero o más.
 */
export const AlertaStockInsuficienteSchema = AlertaBaseSchema.extend({
  tipo: z.literal('STOCK_INSUFICIENTE'),
  cantidadDisponible: z.number(),
  faltante: z.number().positive(),
});

/**
 * Consumo de una inspección cuya unidad no se puede convertir a la del insumo: no se descontó y queda pendiente de
 * ajuste. Desaparece si la inspección se vuelve a cerrar con una unidad compatible.
 */
export const AlertaConsumoSinConversionSchema = AlertaBaseSchema.extend({
  tipo: z.literal('CONSUMO_SIN_CONVERSION'),
  inspeccionId: z.string().uuid(),
  lote: z.string().nullable(),
  cantidadRegistrada: z.number(),
  unidadRegistrada: z.string().nullable(),
  motivo: z.string(),
  registradoEn: z.string(),
});

export const AlertaInventarioSchema = z.discriminatedUnion('tipo', [
  AlertaStockBajoSchema,
  AlertaStockInsuficienteSchema,
  AlertaConsumoSinConversionSchema,
]);
export type AlertaInventario = z.infer<typeof AlertaInventarioSchema>;

export const AlertasInventarioResponseSchema = z.object({
  total: z.number().int().min(0),
  items: z.array(AlertaInventarioSchema),
});
export type AlertasInventarioResponse = z.infer<typeof AlertasInventarioResponseSchema>;
