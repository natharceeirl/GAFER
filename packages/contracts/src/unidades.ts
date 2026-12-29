import { UnidadMedidaInsumoSchema, type UnidadMedidaInsumo } from './catalogos';

/** Singular y plural de cada unidad como se leen en pantalla; las abreviaturas de medida no cambian. */
const NOMBRES: Record<UnidadMedidaInsumo, readonly [string, string]> = {
  ML: ['ml', 'ml'],
  L: ['L', 'L'],
  G: ['g', 'g'],
  KG: ['kg', 'kg'],
  SOBRE: ['sobre', 'sobres'],
  BLOQUE: ['bloque', 'bloques'],
  UNIDAD: ['unidad', 'unidades'],
};

/** «sobre» para 1 y «sobres» para lo demás; sin cantidad, el plural. Una unidad escrita en campo que no se reconoce queda igual. */
export function nombreUnidadMedida(unidad: string, cantidad?: number): string {
  const conocida = UnidadMedidaInsumoSchema.safeParse(unidad.trim().toUpperCase());
  if (!conocida.success) return unidad.trim();
  return NOMBRES[conocida.data][Math.abs(cantidad ?? 0) === 1 ? 0 : 1];
}

/** «1 sobre», «28 sobres», «2.5 L»: hasta 3 decimales, sin ceros sobrantes. */
export function cantidadConUnidad(cantidad: number, unidad: string | null): string {
  const redondeada = Number(cantidad.toFixed(3));
  return unidad ? `${redondeada} ${nombreUnidadMedida(unidad, redondeada)}` : String(redondeada);
}
