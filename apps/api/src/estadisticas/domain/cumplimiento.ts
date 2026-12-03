/** Visitas ejecutadas sobre programadas, en porcentaje entero; null si no hubo nada programado. */
export function porcentajeCumplimiento(ejecutadas: number, programadas: number): number | null {
  if (programadas <= 0) return null;
  return Math.min(100, Math.round((ejecutadas / programadas) * 100));
}
