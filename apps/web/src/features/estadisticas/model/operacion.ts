import type { ConsumoMensualInsumo, ServiciosPorTipoResponse, TipoServicio, UnidadMedidaInsumo } from '@gafer/contracts';
import { TIPOS_SERVICIO } from '../../cliente-expediente/model/catalogos-servicio';
import { etiquetaMes, type TonoSerie } from '../components/Graficos';

/**
 * Servicios por tipo y consumo mensual de insumos del panel. Las definiciones de cada métrica están en
 * @gafer/contracts (estadisticas-operacion.ts).
 */

/** Color fijo de cada tipo de servicio, para que no cambie entre filtros. */
const TONO_TIPO: Record<TipoServicio, TonoSerie> = {
  DRT: 'marca',
  DSS: 'naranja',
  DSF: 'info',
  LRA: 'verde',
  LTG: 'amarillo',
  LTS: 'info-oscuro',
  LAM: 'tinta',
};

export interface SerieTipo {
  tipo: TipoServicio;
  nombre: string;
  tono: TonoSerie;
  total: number;
}

/** Series (tipos con servicios, del más frecuente al menos) y un grupo por mes con los valores en ese orden. */
export function serviciosPorTipoPorMes(respuesta: ServiciosPorTipoResponse): {
  series: SerieTipo[];
  grupos: Array<{ clave: string; etiqueta: string; valores: number[] }>;
} {
  const series = TIPOS_SERVICIO.map((t) => ({ tipo: t.id, nombre: t.nombre, tono: TONO_TIPO[t.id], total: respuesta.totales[t.id] }))
    .filter((s) => s.total > 0)
    .sort((a, b) => b.total - a.total);
  const grupos = respuesta.porMes.map((m) => ({ clave: m.mes, etiqueta: etiquetaMes(m.mes), valores: series.map((s) => m.porTipo[s.tipo]) }));
  return { series, grupos };
}

/** Los `n` insumos más usados: el API ya los ordena por las inspecciones que los usaron. */
export function insumosMasUsados(insumos: readonly ConsumoMensualInsumo[], n: number): ConsumoMensualInsumo[] {
  return insumos.slice(0, n);
}

/** El insumo elegido; si ya no figura (cambió el filtro), el más usado. */
export function consumoDelInsumo(insumos: readonly ConsumoMensualInsumo[], insumoId: string): ConsumoMensualInsumo | undefined {
  return insumos.find((i) => i.insumoId === insumoId) ?? insumos[0];
}

const UNIDADES: Record<UnidadMedidaInsumo, string> = {
  ML: 'ml',
  L: 'L',
  G: 'g',
  KG: 'kg',
  SOBRE: 'sobres',
  BLOQUE: 'bloques',
  UNIDAD: 'unidades',
};

/** La unidad del catálogo como se lee en pantalla («ml», «kg», «bloques»). */
export function nombreUnidad(unidad: UnidadMedidaInsumo): string {
  return UNIDADES[unidad];
}
