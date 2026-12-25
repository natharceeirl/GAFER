import { MAX_CONSUMOS_RECIENTES } from '@gafer/contracts';
import type {
  ConsumoInsumosResponse,
  ConsumoReciente,
  ConsumoMensualInsumo,
  ConteoPorTipoServicio,
  ServiciosPorTipoResponse,
  TipoServicio,
  UnidadMedidaInsumo,
} from '@gafer/contracts';
import { convertirAUnidadDelInsumo, redondearCantidad } from '../../inventario/domain/conversion-unidades';
import { mesesDelPeriodo } from './estadisticas-drt';

/**
 * Servicios por tipo y consumo mensual de insumos del panel, a partir de las inspecciones ejecutadas del período.
 * Las definiciones de cada métrica están en @gafer/contracts (estadisticas-operacion.ts).
 */

export interface Periodo {
  desde: string;
  hasta: string;
}

/** Inspección ejecutada del período con el tipo de su servicio contratado. */
export interface InspeccionPorTipo {
  fecha: string;
  tipo: TipoServicio;
}

/** Un insumo congelado en el cierre de una inspección ejecutada, tal como quedó en el snapshot (sin validar). */
export interface LineaConsumo {
  inspeccionId: string;
  fecha: string;
  insumoId: string | null;
  cantidad: unknown;
  unidad: unknown;
  /** El insumo en el catálogo actual; null si ya no existe. */
  insumo: { nombre: string; unidad: UnidadMedidaInsumo } | null;
}

function ceros(): ConteoPorTipoServicio {
  return { DSF: 0, DSS: 0, DRT: 0, LRA: 0, LTG: 0, LTS: 0, LAM: 0 };
}

export function calcularServiciosPorTipo(inspecciones: readonly InspeccionPorTipo[], periodo: Periodo): ServiciosPorTipoResponse {
  const totales = ceros();
  const porMes = new Map(mesesDelPeriodo(periodo.desde, periodo.hasta).map((mes) => [mes, { mes, total: 0, porTipo: ceros() }]));
  for (const { fecha, tipo } of inspecciones) {
    totales[tipo] += 1;
    const mes = porMes.get(fecha.slice(0, 7));
    if (mes) {
      mes.total += 1;
      mes.porTipo[tipo] += 1;
    }
  }
  return { desde: periodo.desde, hasta: periodo.hasta, total: inspecciones.length, totales, porMes: [...porMes.values()] };
}

interface Acumulado {
  insumoId: string;
  nombre: string;
  unidad: UnidadMedidaInsumo;
  inspecciones: Set<string>;
  porMes: Map<string, number>;
}

export function calcularConsumoInsumos(lineas: readonly LineaConsumo[], periodo: Periodo): ConsumoInsumosResponse {
  const meses = mesesDelPeriodo(periodo.desde, periodo.hasta);
  const insumos = new Map<string, Acumulado>();
  let consumosSinConvertir = 0;

  for (const linea of lineas) {
    // Sin cantidad registrada no hay consumo que mostrar.
    if (typeof linea.cantidad !== 'number' || !Number.isFinite(linea.cantidad) || linea.cantidad <= 0) continue;
    const unidadRegistrada = typeof linea.unidad === 'string' ? linea.unidad : null;
    const conversion =
      linea.insumoId && linea.insumo ? convertirAUnidadDelInsumo(linea.cantidad, unidadRegistrada, linea.insumo.unidad) : null;
    if (!linea.insumoId || !linea.insumo || !conversion?.ok) {
      consumosSinConvertir += 1;
      continue;
    }
    const acumulado = insumos.get(linea.insumoId) ?? {
      insumoId: linea.insumoId,
      nombre: linea.insumo.nombre,
      unidad: linea.insumo.unidad,
      inspecciones: new Set<string>(),
      porMes: new Map(meses.map((m) => [m, 0])),
    };
    acumulado.inspecciones.add(linea.inspeccionId);
    const mes = linea.fecha.slice(0, 7);
    if (acumulado.porMes.has(mes)) acumulado.porMes.set(mes, redondearCantidad(acumulado.porMes.get(mes)! + conversion.cantidad));
    insumos.set(linea.insumoId, acumulado);
  }

  const resultado: ConsumoMensualInsumo[] = [...insumos.values()].map((a) => ({
    insumoId: a.insumoId,
    nombre: a.nombre,
    unidad: a.unidad,
    inspecciones: a.inspecciones.size,
    total: redondearCantidad([...a.porMes.values()].reduce((s, c) => s + c, 0)),
    porMes: [...a.porMes.entries()].map(([mes, cantidad]) => ({ mes, cantidad })),
  }));
  resultado.sort((a, b) => b.inspecciones - a.inspecciones || a.nombre.localeCompare(b.nombre, 'es') || a.insumoId.localeCompare(b.insumoId));
  return { desde: periodo.desde, hasta: periodo.hasta, insumos: resultado, consumosSinConvertir };
}

/** Línea de consumo con el cliente de su inspección, para el resumen de clientes. */
export type LineaConsumoCliente = LineaConsumo & { clienteId: string };

/**
 * Consumos recientes del resumen de clientes (spec §11): por cliente, sus insumos más usados del período con las mismas
 * reglas del consumo mensual. Un cliente sin consumos convertibles no figura en el resultado.
 */
export function consumosRecientesPorCliente(lineas: readonly LineaConsumoCliente[], periodo: Periodo): Map<string, ConsumoReciente[]> {
  const porCliente = new Map<string, LineaConsumoCliente[]>();
  for (const linea of lineas) porCliente.set(linea.clienteId, [...(porCliente.get(linea.clienteId) ?? []), linea]);

  const resultado = new Map<string, ConsumoReciente[]>();
  for (const [clienteId, propias] of porCliente) {
    const { insumos } = calcularConsumoInsumos(propias, periodo);
    if (insumos.length === 0) continue;
    resultado.set(
      clienteId,
      insumos
        .slice(0, MAX_CONSUMOS_RECIENTES)
        .map((i) => ({ insumoId: i.insumoId, nombre: i.nombre, unidad: i.unidad, cantidad: i.total, inspecciones: i.inspecciones })),
    );
  }
  return resultado;
}
