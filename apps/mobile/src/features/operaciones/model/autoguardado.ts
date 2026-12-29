/** Pausa tras la última tecla antes de guardar el borrador en el teléfono. */
const PAUSA_MS = 1500;
/** Tope: nunca pasa más tiempo sin guardar, aunque se escriba sin pausa y la app se cierre de golpe. */
const TOPE_MS = 5000;

/** Milisegundos a esperar para guardar, sabiendo desde cuándo hay cambios pendientes. */
export function esperaAutoguardado(ahora: number, pendienteDesde: number, pausa = PAUSA_MS, tope = TOPE_MS): number {
  return Math.max(0, Math.min(pausa, pendienteDesde + tope - ahora));
}
