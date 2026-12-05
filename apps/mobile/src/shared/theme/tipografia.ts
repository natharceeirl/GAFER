/**
 * Tipografía de la app: Atkinson Hyperlegible (diseñada para baja visión).
 * Solo existe en 400 y 700. En Android una familia personalizada no debe llevar además `fontWeight`,
 * así que los estilos que usan fuente() no definen `fontWeight`.
 */
export const FUENTE_NORMAL = 'AtkinsonHyperlegible_400Regular';
export const FUENTE_NEGRITA = 'AtkinsonHyperlegible_700Bold';

export type PesoFuente = '400' | '500' | '600' | '700' | '800' | '900' | 'normal' | 'bold';

export function fuente(peso: PesoFuente = '400'): { fontFamily: string } {
  const negrita = peso === 'bold' || Number(peso) >= 600;
  return { fontFamily: negrita ? FUENTE_NEGRITA : FUENTE_NORMAL };
}
