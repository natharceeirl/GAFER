import type { ActividadTecnico, Alerta, CategoriaAlerta, TipoServicio } from '@gafer/contracts';

/**
 * Historial de servicios de la maqueta. Ya no alimenta el panel de control (GAF-69): solo lo siguen usando el
 * expediente del cliente y el Mapa Murino de demostración.
 */
export interface ServicioRegistro {
  id: string;
  fecha: string;
  clienteId: string;
  cliente: string;
  proyecto: string;
  tipo: TipoServicio;
  tecnico: string | null;
  ejecutado: boolean;
  consumos: Array<{ producto: string; cantidad: number; unidad: string }>;
}

export interface EstacionCritica {
  cliente: string;
  proyecto: string;
  plano: string;
  estacion: number;
  visitasConsecutivas: number;
}

export interface Serie {
  etiqueta: string;
  valor: number;
}

const DIA_MS = 86_400_000;

function aUtc(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / DIA_MS);
}

/** Los últimos `n` meses (YYYY-MM), terminando en el mes de `hoy`. */
export function mesesHasta(hoy: string, n: number): string[] {
  const [a, m] = hoy.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const fecha = new Date(Date.UTC(a, m - 1 - (n - 1 - i), 1));
    return `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

export interface PeriodoMensual {
  mes: string;
  desde: string;
  hasta: string;
}

/** Un período por mes para consultar el API: el mes completo, y el mes en curso solo hasta hoy. */
export function periodosMensuales(hoy: string, n: number): PeriodoMensual[] {
  return mesesHasta(hoy, n).map((mes) => {
    const [a, m] = mes.split('-').map(Number);
    const ultimo = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
    return { mes, desde: `${mes}-01`, hasta: ultimo < hoy ? ultimo : hoy };
  });
}

/** Tono visual de cada tarjeta de alertas (clases `alertas__tarjeta--*`). */
export type TonoAlerta = 'rojo' | 'amarillo' | 'ink';

const CATEGORIAS: Array<{ categoria: CategoriaAlerta; titulo: string; tono: TonoAlerta }> = [
  { categoria: 'ESTACION_AURA_ROJA', titulo: 'Estaciones en aura roja', tono: 'rojo' },
  { categoria: 'CERTIFICADO_POR_VENCER', titulo: 'Certificados vencidos o por vencer', tono: 'amarillo' },
  // GAF-79: alertas del inventario (stock bajo y consumos que no se pudieron descontar por la unidad).
  { categoria: 'STOCK_BAJO', titulo: 'Insumos con stock bajo', tono: 'amarillo' },
  { categoria: 'DOCUMENTO_PENDIENTE', titulo: 'Documentos en revisión +48 h', tono: 'amarillo' },
  { categoria: 'CONSUMO_SIN_CONVERSION', titulo: 'Consumos sin descontar', tono: 'ink' },
  { categoria: 'CLIENTE_SIN_SERVICIO', titulo: 'Clientes sin servicio 90+ días', tono: 'ink' },
];

/** Alertas del API en categorías fijas: ocupan lo mismo con 6 o con 600 alertas. */
export function agruparAlertas(alertas: readonly Alerta[]) {
  return CATEGORIAS.map((c) => {
    const propias = alertas.filter((a) => a.categoria === c.categoria);
    // Un certificado ya vencido pesa más que uno por vencer.
    const tono: TonoAlerta = propias.some((a) => a.severidad === 'ALTA') ? 'rojo' : c.tono;
    return { ...c, tono, alertas: propias };
  });
}

export type EnlaceAlerta =
  | { tipo: 'documento'; documentoId: string }
  | { tipo: 'mapa'; clienteId: string; proyectoId: string }
  | { tipo: 'cliente'; clienteId: string }
  | { tipo: 'inventario' };

/** A dónde lleva cada alerta: al documento, al mapa de la sede de la estación, al inventario o a la ficha del cliente. */
export function enlaceDeAlerta(alerta: Alerta): EnlaceAlerta {
  const e = alerta.entidad;
  if (e.tipo === 'DOCUMENTO') return { tipo: 'documento', documentoId: e.documentoId };
  if (e.tipo === 'ESTACION') return { tipo: 'mapa', clienteId: e.clienteId, proyectoId: e.proyectoId };
  if (e.tipo === 'INSUMO') return { tipo: 'inventario' };
  return { tipo: 'cliente', clienteId: e.clienteId };
}

/** Programadas y ejecutadas del período, sumando todas las filas (también las visitas sin titular). */
export function totalesDeActividad(filas: readonly ActividadTecnico[]) {
  return filas.reduce((t, f) => ({ programados: t.programados + f.visitasProgramadas, ejecutados: t.ejecutados + f.visitasEjecutadas }), {
    programados: 0,
    ejecutados: 0,
  });
}

/** Visitas ejecutadas como titular por cada técnico, de mayor a menor; omite la fila sin titular y los ceros. */
export function serviciosPorTecnico(filas: readonly ActividadTecnico[]): Serie[] {
  return filas
    .filter((f) => f.tecnicoNombre !== null && f.visitasEjecutadas > 0)
    .map((f) => ({ etiqueta: f.tecnicoNombre as string, valor: f.visitasEjecutadas }))
    .sort((a, b) => b.valor - a.valor || a.etiqueta.localeCompare(b.etiqueta));
}

export interface VencimientoCliente {
  clienteId: string;
  cliente: string;
  fecha: string;
  dias: number;
}

/** Próximo vencimiento de certificado de cada cliente (GAF-71) agrupado en vencidos y en 30, 60 y 90 días. */
export function vencimientosPorPlazo(
  filas: ReadonlyArray<{ clienteId: string; codigoCorto: string; proximoVencimiento: string | null }>,
  hoy: string,
) {
  const conDias: VencimientoCliente[] = filas
    .flatMap((f) => (f.proximoVencimiento ? [{ clienteId: f.clienteId, cliente: f.codigoCorto, fecha: f.proximoVencimiento, dias: diasEntre(hoy, f.proximoVencimiento) }] : []))
    .sort((a, b) => a.dias - b.dias || a.cliente.localeCompare(b.cliente));
  return {
    vencidos: conDias.filter((v) => v.dias < 0),
    en30: conDias.filter((v) => v.dias >= 0 && v.dias <= 30),
    en60: conDias.filter((v) => v.dias > 30 && v.dias <= 60),
    en90: conDias.filter((v) => v.dias > 60 && v.dias <= 90),
  };
}
