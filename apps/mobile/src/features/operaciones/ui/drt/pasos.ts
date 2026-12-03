/**
 * Pasos del acta DRT (Fase B). El orden sigue el recorrido del técnico en la sede y deja la firma al final.
 * Los números de sección del modelo (acta-faltantes.ts) no cambian: cada paso apunta a su sección.
 */
import type { Faltante } from '../../model/acta-faltantes';

export interface PasoActa {
  numero: number;
  titulo: string;
  /** Sección del modelo de faltantes que se corrige en este paso; null para las fotos (no tienen sección). */
  seccion: number | null;
}

export const PASOS_ACTA: readonly PasoActa[] = [
  { numero: 1, titulo: 'Datos generales', seccion: 1 },
  { numero: 2, titulo: 'Actividad', seccion: 2 },
  { numero: 3, titulo: 'Cebos', seccion: 3 },
  { numero: 4, titulo: 'Trampas', seccion: 4 },
  { numero: 5, titulo: 'Especies', seccion: 5 },
  { numero: 6, titulo: 'Estaciones', seccion: 8 },
  { numero: 7, titulo: 'Fotos de evidencia', seccion: null },
  { numero: 8, titulo: 'Resultados y recomendaciones', seccion: 6 },
  { numero: 9, titulo: 'Firmas y conformidad', seccion: 7 },
];

export const TOTAL_PASOS = PASOS_ACTA.length;
export const PASO_ESTACIONES = 6;
export const PASO_FOTOS = 7;

export function tituloDelPaso(numero: number): string {
  return PASOS_ACTA.find((p) => p.numero === numero)?.titulo ?? '';
}

/** Paso donde se corrige un faltante; null si no pertenece a ninguno. */
export function pasoDeFaltante(f: Faltante): number | null {
  if (f.seccion !== null) {
    return PASOS_ACTA.find((p) => p.seccion === f.seccion)?.numero ?? null;
  }
  return f.campo === 'fotos' || f.campo.startsWith('fotos.') ? PASO_FOTOS : null;
}

/** Cuántos datos faltan en cada paso (solo los que tienen alguno). */
export function contarPorPaso(faltantes: readonly Faltante[]): Record<number, number> {
  const cuenta: Record<number, number> = {};
  for (const f of faltantes) {
    const paso = pasoDeFaltante(f);
    if (paso !== null) cuenta[paso] = (cuenta[paso] ?? 0) + 1;
  }
  return cuenta;
}

/**
 * Primer faltante que se puede corregir en un paso. Con `desdePaso` busca desde ese paso (inclusive) hacia
 * delante y, si no hay más, vuelve al principio. Sin él, devuelve el del paso más cercano al inicio.
 */
export function siguienteFaltante(
  faltantes: readonly Faltante[],
  desdePaso = 1,
): { faltante: Faltante; paso: number } | null {
  let mejor: { faltante: Faltante; paso: number; distancia: number } | null = null;
  for (const f of faltantes) {
    const paso = pasoDeFaltante(f);
    if (paso === null) continue;
    const distancia = (paso - desdePaso + TOTAL_PASOS) % TOTAL_PASOS;
    if (mejor === null || distancia < mejor.distancia) mejor = { faltante: f, paso, distancia };
  }
  return mejor ? { faltante: mejor.faltante, paso: mejor.paso } : null;
}

export type EstadoPaso = 'completo' | 'faltan' | 'sinRevisar';

export interface ResumenPaso {
  numero: number;
  titulo: string;
  estado: EstadoPaso;
  faltan: number;
  texto: string;
}

export function textoEstadoPaso(estado: EstadoPaso, faltan: number): string {
  if (estado === 'completo') return 'Completo';
  if (estado === 'sinRevisar') return 'Sin revisar';
  return faltan === 1 ? 'Falta 1 dato' : `Faltan ${faltan} datos`;
}

/**
 * Estado de cada paso para la lista y la barra de progreso. Un paso que el técnico aún no abrió (y que no pasó
 * por un intento de finalizar) figura "Sin revisar"; si ya lo vio, queda "Completo" o dice cuántos datos faltan.
 */
export function resumirPasos(
  faltantes: readonly Faltante[],
  visitados: Readonly<Record<number, boolean>>,
  intentoFinalizar: boolean,
): ResumenPaso[] {
  const cuenta = contarPorPaso(faltantes);
  return PASOS_ACTA.map((p) => {
    const faltan = cuenta[p.numero] ?? 0;
    const visto = !!visitados[p.numero] || intentoFinalizar;
    const estado: EstadoPaso = !visto ? 'sinRevisar' : faltan > 0 ? 'faltan' : 'completo';
    return { numero: p.numero, titulo: p.titulo, estado, faltan, texto: textoEstadoPaso(estado, faltan) };
  });
}
