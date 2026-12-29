import { nombreUnidadMedida, type UnidadMedidaInsumo } from '@gafer/contracts';

/**
 * Conversión de lo registrado en campo a la unidad de medida del insumo (GAF-78).
 *
 * Conversiones soportadas:
 *   - Volumen: ML ↔ L (1 L = 1000 ml).
 *   - Masa: G ↔ KG (1 kg = 1000 g).
 *   - Conteo (SOBRE, BLOQUE, UNIDAD): solo la misma unidad, sin conversión.
 * No se convierte volumen a masa (ni al revés) ni entre unidades de conteo distintas: dependería de la densidad o del
 * peso de cada presentación, que el catálogo no registra. Esos consumos no se descuentan; quedan pendientes de ajuste.
 * Sin unidad registrada (consumos anteriores a GAF-108) se asume la unidad del insumo.
 */

type Dimension = 'VOLUMEN' | 'MASA' | 'CONTEO';

const FACTORES: Record<UnidadMedidaInsumo, { dimension: Dimension; factor: number }> = {
  ML: { dimension: 'VOLUMEN', factor: 1 },
  L: { dimension: 'VOLUMEN', factor: 1000 },
  G: { dimension: 'MASA', factor: 1 },
  KG: { dimension: 'MASA', factor: 1000 },
  SOBRE: { dimension: 'CONTEO', factor: 1 },
  BLOQUE: { dimension: 'CONTEO', factor: 1 },
  UNIDAD: { dimension: 'CONTEO', factor: 1 },
};

const SINONIMOS: Record<string, UnidadMedidaInsumo> = {
  ml: 'ML', mililitro: 'ML', mililitros: 'ML', cc: 'ML', cm3: 'ML',
  l: 'L', lt: 'L', lts: 'L', litro: 'L', litros: 'L',
  g: 'G', gr: 'G', grs: 'G', gramo: 'G', gramos: 'G',
  kg: 'KG', kgs: 'KG', kilo: 'KG', kilos: 'KG', kilogramo: 'KG', kilogramos: 'KG',
  sobre: 'SOBRE', sobres: 'SOBRE',
  bloque: 'BLOQUE', bloques: 'BLOQUE',
  unidad: 'UNIDAD', unidades: 'UNIDAD', und: 'UNIDAD', unds: 'UNIDAD', un: 'UNIDAD', u: 'UNIDAD',
};

/** Precisión del kardex: NUMERIC(14, 3). */
export function redondearCantidad(valor: number): number {
  return Math.round(valor * 1000) / 1000 || 0;
}

/** Reconoce la unidad escrita en campo ("ml", "Kg", "und."...); null si no se reconoce. */
export function normalizarUnidad(texto: string): UnidadMedidaInsumo | null {
  const limpio = texto.trim().toLowerCase().replace(/\.$/, '');
  return SINONIMOS[limpio] ?? null;
}

export type ResultadoConversion = { ok: true; cantidad: number } | { ok: false; motivo: string };

export function convertirAUnidadDelInsumo(
  cantidad: number,
  unidadRegistrada: string | null | undefined,
  unidadInsumo: UnidadMedidaInsumo,
): ResultadoConversion {
  if (unidadRegistrada == null || unidadRegistrada.trim() === '') {
    return { ok: true, cantidad: redondearCantidad(cantidad) };
  }
  const origen = normalizarUnidad(unidadRegistrada);
  if (!origen) return { ok: false, motivo: `Unidad no reconocida: ${unidadRegistrada.trim()}` };
  if (origen === unidadInsumo) return { ok: true, cantidad: redondearCantidad(cantidad) };

  const de = FACTORES[origen];
  const a = FACTORES[unidadInsumo];
  if (de.dimension !== a.dimension || de.dimension === 'CONTEO') {
    return { ok: false, motivo: `La unidad ${unidadRegistrada.trim()} no se puede convertir a ${nombreUnidadMedida(unidadInsumo)}` };
  }
  return { ok: true, cantidad: redondearCantidad((cantidad * de.factor) / a.factor) };
}
