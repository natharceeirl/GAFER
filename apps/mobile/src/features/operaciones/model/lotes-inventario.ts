/**
 * Lotes del inventario descargados con la agenda o las sedes (§4, §7.4): sirven sin conexión para elegir el lote, tomar
 * su vencimiento y avisar si el lote escrito no existe o está vencido.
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

function vencido(fechaVencimiento: string | null | undefined, hoy: string): boolean {
  return Boolean(fechaVencimiento && fechaVencimiento < hoy);
}

/** Con un solo lote vigente en el inventario se elige solo, con su vencimiento. Vencido o con varios, no. */
export function loteUnicoVigente(lotes: readonly LoteDisponibleAgenda[] | undefined, hoy: string): LoteElegido | undefined {
  const conNumero = (lotes ?? []).filter((l) => l.lote.trim());
  if (conNumero.length !== 1 || vencido(conNumero[0].fechaVencimiento, hoy)) return undefined;
  const [unico] = conNumero;
  return { lote: unico.lote.trim(), ...(unico.fechaVencimiento ? { vencimiento: unico.fechaVencimiento } : {}) };
}

/**
 * Lote que se propone al abrir el formulario: el único vigente del inventario; si no hay inventario descargado, el de la
 * última visita. Si el de la última visita ya no está en inventario (se agotó), no se propone.
 */
export function loteSugerido(
  lotes: readonly LoteDisponibleAgenda[] | undefined,
  previo: LoteElegido | undefined,
  hoy: string,
): LoteElegido | undefined {
  const unico = loteUnicoVigente(lotes, hoy);
  if (unico) return unico;
  if (!previo?.lote.trim()) return undefined;
  if (!lotes) return previo;
  const enInventario = buscarLoteInventario(previo.lote, lotes);
  if (!enInventario || vencido(enInventario.fechaVencimiento, hoy)) return undefined;
  return {
    lote: enInventario.lote.trim(),
    ...((enInventario.fechaVencimiento ?? previo.vencimiento) ? { vencimiento: enInventario.fechaVencimiento ?? previo.vencimiento } : {}),
  };
}

export type AvisoLote = 'NO_EXISTE' | 'VENCIDO' | 'SIN_STOCK' | null;

/**
 * Aviso del lote escrito frente al inventario descargado: no existe o está vencido (por el inventario o por la fecha
 * escrita). Si el inventario no tiene ningún lote con stock se avisa aunque no haya lote escrito. Sin inventario
 * descargado no se puede saber si existe, así que solo se revisa la fecha.
 */
export function avisoLote(
  lote: string | undefined,
  vencimiento: string | undefined,
  lotes: readonly LoteDisponibleAgenda[] | undefined,
  hoy: string,
): AvisoLote {
  const sinStock = lotes?.length === 0;
  if (!lote?.trim()) return sinStock ? 'SIN_STOCK' : null;
  if (sinStock) return vencido(vencimiento, hoy) ? 'VENCIDO' : 'SIN_STOCK';
  const encontrado = buscarLoteInventario(lote, lotes);
  if (lotes && !encontrado) return 'NO_EXISTE';
  if (vencido(encontrado?.fechaVencimiento ?? vencimiento, hoy)) return 'VENCIDO';
  return null;
}

export const TEXTO_AVISO_LOTE: Record<Exclude<AvisoLote, null>, string> = {
  NO_EXISTE: 'Este lote no figura en el inventario. Revise el número antes de cerrar.',
  SIN_STOCK: 'El inventario no tiene lotes con stock de este producto. Revise el número del envase y avise a la oficina.',
  VENCIDO: 'Este lote está vencido. Revise el producto antes de aplicarlo.',
};
