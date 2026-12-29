/**
 * Lotes del inventario descargados con la agenda o las sedes (§4, §7.4): sirven sin conexión para elegir el lote, tomar
 * su vencimiento y avisar si el lote declarado no figura, está vencido o no alcanza. El teléfono solo avisa: el lote es
 * lo que el técnico aplicó de verdad y el saldo lo lleva el servidor.
 * Una lista vacía significa «ningún lote con stock»; `undefined`, que el inventario no se descargó.
 */
import type { LoteDisponibleAgenda } from '@gafer/contracts';

export interface LoteElegido {
  lote: string;
  vencimiento?: string;
}

/** Identidad de un lote: el inventario no distingue mayúsculas ni espacios alrededor. */
export function claveLote(lote: string): string {
  return lote.trim().toLowerCase();
}

/** Lote del inventario con ese número (sin distinguir mayúsculas); undefined si no está. */
export function buscarLoteInventario(
  lote: string | undefined,
  lotes: readonly LoteDisponibleAgenda[] | undefined,
): LoteDisponibleAgenda | undefined {
  if (!lote?.trim() || !lotes) return undefined;
  return lotes.find((l) => claveLote(l.lote) === claveLote(lote));
}

export function loteVencido(fechaVencimiento: string | null | undefined, hoy: string): boolean {
  return Boolean(fechaVencimiento && fechaVencimiento < hoy);
}

/**
 * Orden de uso: primero el vigente que vence antes (lo más antiguo se gasta primero); después los que no tienen
 * vencimiento registrado y al final los vencidos.
 */
export function ordenarPorVencimiento<T extends { lote: string }>(
  lotes: readonly T[],
  vencimientoDe: (lote: T) => string | null | undefined,
  hoy: string,
): T[] {
  const grupo = (l: T) => {
    const v = vencimientoDe(l);
    return loteVencido(v, hoy) ? 2 : v ? 0 : 1;
  };
  return [...lotes].sort(
    (a, b) => grupo(a) - grupo(b) || (vencimientoDe(a) ?? '').localeCompare(vencimientoDe(b) ?? '') || a.lote.localeCompare(b.lote),
  );
}

/** Lote vigente y con saldo que vence primero, con su vencimiento; undefined si no hay ninguno utilizable. */
export function loteQueVencePrimero(lotes: readonly LoteDisponibleAgenda[] | undefined, hoy: string): LoteElegido | undefined {
  const utilizables = (lotes ?? []).filter((l) => l.lote.trim() && l.cantidadDisponible > 0 && !loteVencido(l.fechaVencimiento, hoy));
  const [primero] = ordenarPorVencimiento(utilizables, (l) => l.fechaVencimiento, hoy);
  if (!primero) return undefined;
  return { lote: primero.lote.trim(), ...(primero.fechaVencimiento ? { vencimiento: primero.fechaVencimiento } : {}) };
}

/**
 * Lote que se propone: el que vence primero en el inventario; si no hay inventario descargado, el de la última visita.
 * El técnico lo confirma o lo cambia; después de elegido nunca se cambia solo.
 */
export function loteSugerido(
  lotes: readonly LoteDisponibleAgenda[] | undefined,
  previo: LoteElegido | undefined,
  hoy: string,
): LoteElegido | undefined {
  if (lotes) return loteQueVencePrimero(lotes, hoy);
  return previo?.lote.trim() ? previo : undefined;
}

export type AvisoLote = 'NO_EXISTE' | 'VENCIDO' | 'SIN_STOCK' | null;

/**
 * Aviso del lote declarado frente al inventario descargado: no figura o está vencido (por el inventario o por la fecha
 * escrita). Si el inventario no tiene ningún lote con stock se avisa aunque no haya lote escrito. Sin inventario
 * descargado no se puede saber si figura, así que solo se revisa la fecha.
 */
export function avisoLote(
  lote: string | undefined,
  vencimiento: string | undefined,
  lotes: readonly LoteDisponibleAgenda[] | undefined,
  hoy: string,
): AvisoLote {
  const sinStock = lotes?.length === 0;
  if (!lote?.trim()) return sinStock ? 'SIN_STOCK' : null;
  const encontrado = buscarLoteInventario(lote, lotes);
  // Lo más grave primero: un lote vencido se avisa como vencido aunque además no figure.
  if (loteVencido(encontrado?.fechaVencimiento ?? vencimiento, hoy)) return 'VENCIDO';
  if (sinStock) return 'SIN_STOCK';
  return lotes && !encontrado ? 'NO_EXISTE' : null;
}

export const TEXTO_AVISO_LOTE: Record<Exclude<AvisoLote, null>, string> = {
  NO_EXISTE: 'Este lote no figura con stock en el inventario. Se registrará tal como lo escribió: compárelo con el envase.',
  SIN_STOCK: 'El inventario no tiene lotes con stock de este producto. Escriba el lote del envase y avise a la oficina.',
  VENCIDO: 'LOTE VENCIDO. Se puede registrar, pero quedará en el informe. Confirme que es el producto aplicado.',
};

const FACTOR: Record<string, { base: string; factor: number }> = {
  kg: { base: 'g', factor: 1000 },
  g: { base: 'g', factor: 1 },
  l: { base: 'ml', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
};

/** Cantidad en su unidad base (g, ml) para comparar; las demás unidades solo se comparan consigo mismas. */
function aBase(n: number, unidad: string | undefined): { valor: number; base: string; factor: number } {
  const clave = (unidad ?? '').trim().toLowerCase();
  const { base, factor } = FACTOR[clave] ?? { base: clave, factor: 1 };
  return { valor: n * factor, base, factor };
}

/** Lo usado de un lote en servicios cerrados en este teléfono que el saldo descargado aún no refleja. */
export interface UsoLote {
  lote: string;
  cantidad: number;
  unidad?: string;
}
export type UsoPorInsumo = ReadonlyMap<string, readonly UsoLote[]>;

/** Lote con su saldo ya rebajado; `sinEnviar` es lo que se restó, en la unidad del lote. */
export type LoteConUso = LoteDisponibleAgenda & { sinEnviar?: number };

/**
 * Lotes con el saldo menos el uso propio no reflejado. Solo para mostrar y avisar: el borrador guarda siempre el saldo
 * del servidor, así nada se resta dos veces.
 */
export function descontarUso(
  lotes: readonly LoteDisponibleAgenda[] | undefined,
  uso: readonly UsoLote[] | undefined,
): readonly LoteConUso[] | undefined {
  if (!lotes || !uso?.length) return lotes;
  return lotes.map((l) => {
    const delLote = aBase(1, l.unidadMedida);
    const sinEnviar = uso
      .filter((u) => claveLote(u.lote) === claveLote(l.lote))
      .map((u) => aBase(u.cantidad, u.unidad?.trim() ? u.unidad : l.unidadMedida))
      .filter((u) => u.base === delLote.base)
      .reduce((total, u) => total + u.valor / delLote.factor, 0);
    const restado = Number(sinEnviar.toPrecision(12));
    if (restado === 0) return l;
    return { ...l, cantidadDisponible: Number((l.cantidadDisponible - restado).toPrecision(12)), sinEnviar: restado };
  });
}

const NOMBRE_UNIDAD: Record<string, readonly [string, string]> = {
  SOBRE: ['sobre', 'sobres'],
  BLOQUE: ['bloque', 'bloques'],
  UNIDAD: ['unidad', 'unidades'],
  // Mismos símbolos que muestra el campo Cantidad.
  KG: ['kg', 'kg'],
  G: ['g', 'g'],
  ML: ['ml', 'ml'],
};

/** «1 bloque», «30 bloques», «2.5 L»: el saldo como se lee en pantalla. */
export function saldoLegible(cantidad: number, unidad: string | undefined): string {
  const nombres = NOMBRE_UNIDAD[(unidad ?? '').trim().toUpperCase()];
  return `${Number(cantidad.toFixed(3))} ${nombres ? nombres[Math.abs(cantidad) === 1 ? 0 : 1] : (unidad ?? '').trim()}`.trim();
}

/** «Saldo 30 L» o, si se restó uso propio pendiente, «Saldo 30 L, con lo que aún no se envía». */
export function textoSaldo(l: { cantidadDisponible: number; unidadMedida?: string; sinEnviar?: number }): string {
  return `Saldo ${saldoLegible(l.cantidadDisponible, l.unidadMedida)}${l.sinEnviar ? ', con lo que aún no se envía' : ''}`;
}

/**
 * Texto si lo usado supera el saldo conocido del lote; null si alcanza o si no se puede comparar (unidades distintas,
 * lote fuera del inventario). Solo avisa: un saldo negativo es válido y lo regulariza la oficina.
 */
export function avisoSaldo(
  cantidad: string | undefined,
  unidad: string | undefined,
  lote: string | undefined,
  lotes: readonly LoteDisponibleAgenda[] | undefined,
): string | null {
  const encontrado = buscarLoteInventario(lote, lotes);
  const usado = Number((cantidad ?? '').trim().replace(',', '.'));
  if (!encontrado || !Number.isFinite(usado) || usado <= 0) return null;
  const a = aBase(usado, unidad);
  const b = aBase(encontrado.cantidadDisponible, encontrado.unidadMedida);
  if (a.base !== b.base || a.valor <= b.valor) return null;
  return `La cantidad supera el saldo de este lote (${saldoLegible(encontrado.cantidadDisponible, encontrado.unidadMedida)}). Se registrará igual; revise la cantidad.`;
}

export interface LotesDescargados {
  lotes: LoteDisponibleAgenda[];
  /** Fecha y hora (ISO) en que el teléfono recibió estos lotes. */
  actualizadoEn: string;
}

interface InsumoConLotes {
  insumoId: string;
  lote: string;
  vencimiento: string;
  lotesDisponibles?: LoteDisponibleAgenda[];
  lotesActualizadosEn?: string;
}

/**
 * Lleva al servicio abierto los lotes de una descarga más reciente. Nunca cambia el lote ya elegido: solo propone uno
 * donde no hay ninguno. Devuelve la misma lista si no hay nada nuevo.
 */
export function actualizarLotesDeInsumos<T extends InsumoConLotes>(
  insumos: T[],
  descargados: ReadonlyMap<string, LotesDescargados>,
  hoy: string,
  proponer = true,
): T[] {
  let cambio = false;
  const nuevos = insumos.map((ins) => {
    const d = descargados.get(ins.insumoId);
    if (!d || (ins.lotesActualizadosEn && ins.lotesActualizadosEn >= d.actualizadoEn)) return ins;
    cambio = true;
    const propuesto = proponer && !ins.lote.trim() ? loteSugerido(d.lotes, undefined, hoy) : undefined;
    return {
      ...ins,
      lotesDisponibles: d.lotes,
      lotesActualizadosEn: d.actualizadoEn,
      ...(propuesto ? { lote: propuesto.lote, vencimiento: propuesto.vencimiento ?? '' } : {}),
    };
  });
  return cambio ? nuevos : insumos;
}

/**
 * El lote propuesto a un producto que aún no se aplica pudo agotarse con lo que este teléfono no ha enviado: se propone
 * el siguiente que vence primero. Un producto ya aplicado conserva su lote. Devuelve la misma lista si no cambia nada.
 */
export function reemplazarLotesAgotados<T extends InsumoConLotes & { aplicado: boolean; cantidad: string }>(
  insumos: T[],
  uso: UsoPorInsumo,
  hoy: string,
): T[] {
  let cambio = false;
  const nuevos = insumos.map((ins) => {
    if (ins.aplicado || ins.cantidad.trim() || !ins.lote.trim()) return ins;
    const lotes = descontarUso(ins.lotesDisponibles, uso.get(ins.insumoId)) as LoteConUso[] | undefined;
    const actual = buscarLoteInventario(ins.lote, lotes) as LoteConUso | undefined;
    if (!actual?.sinEnviar || actual.cantidadDisponible > 0) return ins;
    const otro = loteQueVencePrimero(lotes, hoy);
    if (!otro) return ins;
    cambio = true;
    return { ...ins, lote: otro.lote, vencimiento: otro.vencimiento ?? '' };
  });
  return cambio ? nuevos : insumos;
}
