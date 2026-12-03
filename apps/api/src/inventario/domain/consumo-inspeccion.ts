import type { UnidadMedidaInsumo } from '@gafer/contracts';
import { convertirAUnidadDelInsumo, redondearCantidad } from './conversion-unidades';

/**
 * Descuento de inventario al cerrar una inspección (GAF-78), pensado como movimientos de kardex ligados a la
 * inspección. Cada cierre calcula lo que la inspección DEBE tener descontado (según su snapshot) y lo compara con lo
 * que YA descontó (suma de sus movimientos): solo se registra la diferencia. Así volver a cerrar una inspección
 * observada nunca descuenta dos veces; si cambió la cantidad, descuenta o devuelve solo lo que cambió.
 */

/** Insumo aplicado tal como quedó en el snapshot del cierre. */
export interface ConsumoDeclarado {
  insumoId: string;
  lote: string;
  cantidad: number;
  unidad: string | null | undefined;
}

export interface MovimientoConsumo {
  tipo: 'CONSUMO' | 'AJUSTE_CONSUMO';
  insumoId: string;
  lote: string;
  /** Con signo, en la unidad del insumo: negativa descuenta, positiva devuelve. */
  cantidad: number;
  unidad: UnidadMedidaInsumo;
  /** Lo registrado en campo, solo cuando el movimiento sale de una única línea (o de líneas con la misma unidad). */
  cantidadRegistrada: number | null;
  unidadRegistrada: string | null;
}

/** Consumo que no se pudo convertir: no descuenta y queda pendiente de ajuste. */
export interface ConsumoPendiente {
  insumoId: string;
  lote: string;
  cantidadRegistrada: number;
  unidadRegistrada: string | null;
  motivo: string;
}

export interface PlanDescuento {
  movimientos: MovimientoConsumo[];
  pendientes: ConsumoPendiente[];
}

export function claveConsumo(insumoId: string, lote: string): string {
  return `${insumoId}|${lote.trim().toUpperCase()}`;
}

interface Acumulado {
  insumoId: string;
  lote: string;
  cantidad: number;
  registradas: Array<{ cantidad: number; unidad: string | null }>;
}

/**
 * @param unidades unidad de medida actual de cada insumo del catálogo.
 * @param yaDescontado suma con signo de los movimientos de la inspección por `claveConsumo`.
 */
export function planificarDescuento(
  consumos: ConsumoDeclarado[],
  unidades: ReadonlyMap<string, UnidadMedidaInsumo>,
  yaDescontado: ReadonlyMap<string, number>,
): PlanDescuento {
  const deseado = new Map<string, Acumulado>();
  const pendientes: ConsumoPendiente[] = [];

  for (const consumo of consumos) {
    const lote = consumo.lote.trim().toUpperCase();
    const unidadRegistrada = consumo.unidad?.trim() || null;
    const unidadInsumo = unidades.get(consumo.insumoId);
    if (!unidadInsumo) {
      pendientes.push({ insumoId: consumo.insumoId, lote, cantidadRegistrada: consumo.cantidad, unidadRegistrada, motivo: 'El insumo no existe en el catálogo' });
      continue;
    }
    const conversion = convertirAUnidadDelInsumo(consumo.cantidad, unidadRegistrada, unidadInsumo);
    if (!conversion.ok) {
      pendientes.push({ insumoId: consumo.insumoId, lote, cantidadRegistrada: consumo.cantidad, unidadRegistrada, motivo: conversion.motivo });
      continue;
    }
    const clave = claveConsumo(consumo.insumoId, lote);
    const acumulado = deseado.get(clave) ?? { insumoId: consumo.insumoId, lote, cantidad: 0, registradas: [] };
    acumulado.cantidad = redondearCantidad(acumulado.cantidad + conversion.cantidad);
    acumulado.registradas.push({ cantidad: consumo.cantidad, unidad: unidadRegistrada });
    deseado.set(clave, acumulado);
  }

  const movimientos: MovimientoConsumo[] = [];
  for (const [clave, acumulado] of deseado) {
    const previo = yaDescontado.get(clave);
    const delta = redondearCantidad(-acumulado.cantidad - (previo ?? 0));
    if (delta === 0) continue;
    // Lo registrado en campo se conserva en el primer descuento, si se resume en una cifra (una sola unidad).
    const unidadComun = acumulado.registradas.every((r) => r.unidad === acumulado.registradas[0].unidad);
    const registro =
      previo === undefined && unidadComun
        ? {
            cantidadRegistrada: redondearCantidad(acumulado.registradas.reduce((suma, r) => suma + r.cantidad, 0)),
            unidadRegistrada: acumulado.registradas[0].unidad,
          }
        : { cantidadRegistrada: null, unidadRegistrada: null };
    movimientos.push({
      tipo: previo === undefined ? 'CONSUMO' : 'AJUSTE_CONSUMO',
      insumoId: acumulado.insumoId,
      lote: acumulado.lote,
      cantidad: delta,
      unidad: unidades.get(acumulado.insumoId)!,
      ...registro,
    });
  }

  // Lo descontado antes que ya no figura en el nuevo cierre se devuelve completo.
  for (const [clave, previo] of yaDescontado) {
    if (deseado.has(clave) || redondearCantidad(previo) === 0) continue;
    const [insumoId, lote] = clave.split('|');
    const unidad = unidades.get(insumoId);
    if (!unidad) continue;
    movimientos.push({ tipo: 'AJUSTE_CONSUMO', insumoId, lote, cantidad: redondearCantidad(-previo), unidad, cantidadRegistrada: null, unidadRegistrada: null });
  }

  return { movimientos, pendientes };
}
