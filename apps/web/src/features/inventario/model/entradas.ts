import { FechaSchema, type EntradaStock } from '@gafer/contracts';
import type { Rol } from '../../auth/model/roles';

export interface DatosEntrada {
  insumoId: string;
  lote: string;
  cantidad: string;
  fecha: string;
  fechaVencimiento: string;
  proveedor: string;
}

/**
 * Decisión C5: el Administrador registra compras y entradas de stock y fija los umbrales; el Supervisor consulta y
 * recibe las alertas. El consumo se descuenta solo al cerrar cada servicio en la app (GAF-78).
 */
export function puedeGestionarInventario(rol: Rol): boolean {
  return rol === 'ADMINISTRADOR';
}

const tieneComoMuchoTresDecimales = (valor: number) => Number(valor.toFixed(3)) === valor;

export function validarEntrada(d: DatosEntrada): Partial<Record<keyof DatosEntrada, string>> {
  const e: Partial<Record<keyof DatosEntrada, string>> = {};
  const cantidad = Number(d.cantidad);
  const fechaVencimiento = d.fechaVencimiento.trim();
  if (d.insumoId === '') e.insumoId = 'Seleccione el producto.';
  if (d.lote.trim() === '') e.lote = 'Campo obligatorio.';
  if (!(cantidad > 0)) e.cantidad = 'Ingrese una cantidad mayor a 0.';
  else if (!tieneComoMuchoTresDecimales(cantidad)) e.cantidad = 'Use como máximo 3 decimales.';
  if (d.fecha === '') e.fecha = 'Campo obligatorio.';
  if (fechaVencimiento === '') e.fechaVencimiento = 'Campo obligatorio.';
  else if (!FechaSchema.safeParse(fechaVencimiento).success) {
    e.fechaVencimiento = 'Ingrese una fecha válida.';
  }
  if (d.proveedor.trim() === '') e.proveedor = 'Campo obligatorio.';
  return e;
}

/** El lote venció antes de hoy (el día del vencimiento todavía vale). Se advierte dos veces, pero no se bloquea. */
export function loteVencido(fechaVencimiento: string, hoy: string): boolean {
  const fecha = fechaVencimiento.trim();
  return FechaSchema.safeParse(fecha).success && fecha < hoy;
}

export function aEntradaStock(d: DatosEntrada): EntradaStock {
  return {
    insumoId: d.insumoId,
    lote: d.lote.trim().toUpperCase(),
    cantidad: Number(d.cantidad),
    fecha: d.fecha,
    fechaVencimiento: d.fechaVencimiento.trim(),
    proveedor: d.proveedor.trim(),
  };
}

/** Umbral escrito en la tabla: vacío lo quita. */
export function validarUmbral(texto: string): { ok: true; valor: number | null } | { ok: false; error: string } {
  if (texto.trim() === '') return { ok: true, valor: null };
  const valor = Number(texto);
  if (!Number.isFinite(valor) || valor < 0) return { ok: false, error: 'Ingrese un número mayor o igual a 0.' };
  if (!tieneComoMuchoTresDecimales(valor)) return { ok: false, error: 'Use como máximo 3 decimales.' };
  return { ok: true, valor };
}

export function formatearCantidad(valor: number): string {
  return String(Number(valor.toFixed(3)));
}
