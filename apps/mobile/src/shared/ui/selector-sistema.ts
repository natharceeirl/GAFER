/**
 * Abre el reloj o el calendario del sistema (Android) para elegir una hora o una fecha (GAF-120).
 * El módulo nativo se carga solo al usarse: así las pruebas (Node) y cualquier plataforma sin él no fallan al importar.
 */
export type ModoSelectorSistema = 'time' | 'date';

/** Devuelve false si el sistema no ofrece el selector (no es Android o el módulo no está), para que la pantalla no quede muda. */
export function abrirSelectorSistema(
  modo: ModoSelectorSistema,
  valorInicial: Date,
  onElegir: (elegido: Date) => void,
  limites?: { minimo?: Date; maximo?: Date },
): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Platform } = require('react-native');
    if (Platform?.OS !== 'android') return false;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DateTimePickerAndroid } = require('@react-native-community/datetimepicker');
    DateTimePickerAndroid.open({
      value: valorInicial,
      mode: modo,
      is24Hour: true,
      ...(limites?.minimo ? { minimumDate: limites.minimo } : {}),
      ...(limites?.maximo ? { maximumDate: limites.maximo } : {}),
      // API vigente de la librería (onChange quedó obsoleto): solo se actúa al confirmar; cancelar no cambia nada.
      onValueChange: (_evento: unknown, fecha: Date) => onElegir(fecha),
      onDismiss: () => undefined,
    });
    return true;
  } catch {
    return false;
  }
}
