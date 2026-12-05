/** Lo que se sabe de un gesto sobre el plano al soltar el dedo. */
export interface ResumenGesto {
  /** Mayor número de dedos que tocaron el plano a la vez durante el gesto (aunque fuera un instante). */
  maxToques: number;
  /** Mayor distancia (dp) que el dedo llegó a separarse del punto donde empezó, aunque luego volviera. */
  distanciaMax: number;
  /** Tiempo (ms) entre apoyar el primer dedo y soltar el último. */
  duracionMs: number;
  /** El gesto llegó a ser pellizco, desplazamiento del plano, arrastre de estación o pulsación larga. */
  hizoOtroGesto: boolean;
  /**
   * Hubo dos o más dedos en algún momento del ciclo táctil: desde que el primer dedo toca el plano hasta que no queda
   * NINGÚN dedo. Sobrevive a un nuevo `grant` del `PanResponder` dentro del mismo ciclo (levantar los dedos de a uno).
   */
  huboMultitactil?: boolean;
  /** Tiempo (ms) desde que terminó el último ciclo multitáctil; sin dato, ninguno reciente. */
  msDesdeFinMultitactil?: number;
}

/** Un toque para crear se mueve menos que esto (dp) en total. */
export const MAX_DISTANCIA_TOQUE_DP = 10;
/** Un toque para crear dura menos que esto (ms). */
export const MAX_DURACION_TOQUE_MS = 250;
/** Tras terminar un gesto multitáctil, un toque nuevo dentro de este plazo (ms) tampoco crea. */
export const GRACIA_MULTITACTIL_MS = 350;

/**
 * ¿El gesto fue un toque real? En Editar, tocar un vacío crea una estación: solo vale un toque con un dedo, que casi no
 * se mueve y es breve. Un segundo dedo (aunque sea un instante), un pellizco, un desplazamiento del plano o un toque
 * largo jamás crean una estación, tampoco al soltar el último dedo de un pellizco, ni un toque que llega justo después
 * de terminar un gesto multitáctil (periodo de gracia).
 */
export function esToqueParaCrear(g: ResumenGesto): boolean {
  return (
    !g.huboMultitactil &&
    (g.msDesdeFinMultitactil ?? Number.POSITIVE_INFINITY) >= GRACIA_MULTITACTIL_MS &&
    g.maxToques === 1 &&
    !g.hizoOtroGesto &&
    g.distanciaMax < MAX_DISTANCIA_TOQUE_DP &&
    g.duracionMs < MAX_DURACION_TOQUE_MS
  );
}

/**
 * ¿El toque que se suelta pertenece a un ciclo multitáctil (o llega en su periodo de gracia)? Entonces no es un toque
 * deliberado: no crea, no selecciona una estación ni deselecciona al tocar un vacío.
 */
export function esGestoContaminado(g: Pick<ResumenGesto, 'huboMultitactil' | 'msDesdeFinMultitactil'>): boolean {
  return Boolean(g.huboMultitactil) || (g.msDesdeFinMultitactil ?? Number.POSITIVE_INFINITY) < GRACIA_MULTITACTIL_MS;
}
