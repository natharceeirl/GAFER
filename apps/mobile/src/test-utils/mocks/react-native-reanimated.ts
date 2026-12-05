/** Doble de `react-native-reanimated` para Vitest (Node): valores compartidos simples y derivados evaluados al crearse. */
export const useSharedValue = <T,>(inicial: T) => ({ value: inicial });
export const useDerivedValue = <T,>(calcular: () => T) => ({ value: calcular() });
/** Sin animación: el valor final se aplica de inmediato. */
export const withTiming = <T,>(valor: T) => valor;
