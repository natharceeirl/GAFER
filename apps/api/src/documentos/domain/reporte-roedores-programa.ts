import type { EstadisticasReporteRoedores } from '@gafer/contracts';
import { porcentajeCumplimiento } from '../../estadisticas/domain/cumplimiento';

/**
 * Reporte de Inspección de Roedores (spec §10.2): lo que depende del programa (el contrato) y no del mapa murino.
 * Lógica pura; los datos los lee la infraestructura.
 */

/** Visita programada del servicio contratado; `ejecutada` = tiene una inspección cerrada vinculada. */
export interface VisitaProgramada {
  id: string;
  /** AAAA-MM-DD */
  fecha: string;
  ejecutada: boolean;
}

/**
 * Cumplimiento del programa (§10.2 barra de progreso): visitas realizadas hasta la del reporte (inclusive, aunque su
 * inspección aún no figure cerrada) sobre todas las programadas del contrato (el servicio de la visita). El porcentaje
 * es el mismo del panel (`porcentajeCumplimiento`). `null` si no hay visitas programadas.
 */
export function cumplimientoDelPrograma(
  visitas: readonly VisitaProgramada[],
  visita: { id: string; fecha: string },
): EstadisticasReporteRoedores['cumplimiento'] {
  if (visitas.length === 0) return null;
  const realizadas = visitas.filter((v) => v.id === visita.id || (v.ejecutada && v.fecha <= visita.fecha)).length;
  const fechas = visitas.map((v) => v.fecha).sort();
  return {
    realizadas,
    programadas: visitas.length,
    porcentaje: porcentajeCumplimiento(realizadas, visitas.length),
    desde: fechas[0],
    hasta: fechas[fechas.length - 1],
  };
}

/**
 * Recomendaciones registradas como ítems: las del catálogo llegan una por elemento; el acta DRT trae un texto libre
 * que se separa por líneas (sin la viñeta inicial). Se descarta lo vacío.
 */
export function itemsDeRecomendaciones(textos: readonly string[]): string[] {
  return textos
    .flatMap((t) => t.split(/\r?\n/))
    .map((linea) => linea.replace(/^\s*[-•*·]\s*/, '').trim())
    .filter((linea) => linea.length > 0);
}

/** Forma de comparar dos recomendaciones: sin mayúsculas, espacios repetidos ni puntuación final. */
function clave(recomendacion: string): string {
  return recomendacion.normalize('NFC').toLocaleLowerCase('es').replace(/\s+/g, ' ').replace(/[\s.;,:]+$/, '').trim();
}

/** Igual que `clave`, sin tildes: el expediente guarda el cumplimiento con el texto en minúsculas y sin tildes. */
function claveSinTildes(recomendacion: string): string {
  return clave(recomendacion.normalize('NFD').replace(/\p{M}/gu, ''));
}

/**
 * Textos marcados como cumplidos en el expediente (`campos_extra.recomendacionesCumplidas` del cliente: texto → marca).
 * Un acta DRT se marca entera, así que cada una de sus líneas cuenta como cumplida.
 */
export function textosCumplidos(marcas: unknown): string[] {
  if (typeof marcas !== 'object' || marcas === null || Array.isArray(marcas)) return [];
  return itemsDeRecomendaciones(
    Object.entries(marcas)
      .filter(([, marca]) => (marca as { cumplida?: unknown } | null)?.cumplida === true)
      .map(([texto]) => texto),
  );
}

export interface RecomendacionesDeVisita {
  /** AAAA-MM-DD */
  fecha: string;
  recomendaciones: readonly string[];
}

export interface AccionCorrectivaPendiente {
  /** Tal como se registró en la visita del reporte. */
  recomendacion: string;
  /** Primera visita anterior en que se dio (AAAA-MM-DD). */
  desde: string;
  /** Visitas en que se dio, contando la del reporte. */
  visitas: number;
}

/**
 * Acciones correctivas pendientes del cliente (§10.2). La spec pide que las estadísticas no requieran ingreso
 * adicional de datos. Las recomendaciones marcadas como cumplidas en el expediente (`cumplidas`) no se listan. Para el
 * resto, regla derivada (a confirmar con GAFER): una recomendación de la visita del reporte que ya se había dado en alguna visita anterior del mismo
 * programa sigue pendiente, porque el técnico la vuelve a recomendar. Se lista con la fecha de la primera vez que se dio
 * y cuántas visitas la repiten; la que no se repite en la visita actual se da por atendida. Se comparan sin distinguir
 * mayúsculas, espacios ni la puntuación final.
 */
export function accionesCorrectivasPendientes(
  actuales: readonly string[],
  anteriores: readonly RecomendacionesDeVisita[],
  cumplidas: readonly string[] = [],
): AccionCorrectivaPendiente[] {
  const vistas = new Set<string>();
  const hechas = new Set(cumplidas.map(claveSinTildes));
  const pendientes: AccionCorrectivaPendiente[] = [];
  for (const recomendacion of itemsDeRecomendaciones(actuales)) {
    const k = clave(recomendacion);
    if (vistas.has(k)) continue;
    vistas.add(k);
    if (hechas.has(claveSinTildes(recomendacion))) continue;
    const fechas = anteriores
      .filter((v) => itemsDeRecomendaciones(v.recomendaciones).some((r) => clave(r) === k))
      .map((v) => v.fecha)
      .sort();
    if (fechas.length > 0) pendientes.push({ recomendacion, desde: fechas[0], visitas: fechas.length + 1 });
  }
  return pendientes;
}
