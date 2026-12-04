const CIFRA = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });

/** Cifra del panel en es-PE: miles separados y a lo más un decimal («12,000», «1,234.6»). */
export function numero(valor: number): string {
  return CIFRA.format(valor);
}

const CANTIDAD = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });

/** Cantidad de un insumo en es-PE, con hasta tres decimales como el kardex («0.125», «1,500.5»). */
export function cantidad(valor: number): string {
  return CANTIDAD.format(valor);
}

/**
 * Porcentaje entero con el signo separado («90 %»). Con un solo argumento lo toma como porcentaje ya calculado;
 * con dos, calcula `parte` de `total` (un total cero da 0 %).
 */
export function porcentaje(valor: number, total?: number): string {
  const pct = total === undefined ? valor : total > 0 ? (valor / total) * 100 : 0;
  return `${numero(Math.round(pct))} %`;
}

export type TonoCumplimiento = 'verde' | 'amarillo' | 'rojo';

/** Semáforo del cumplimiento de visitas: verde desde 90 %, amarillo desde 60 %, rojo por debajo. */
export function tonoCumplimiento(pct: number): TonoCumplimiento {
  if (pct >= 90) return 'verde';
  if (pct >= 60) return 'amarillo';
  return 'rojo';
}
