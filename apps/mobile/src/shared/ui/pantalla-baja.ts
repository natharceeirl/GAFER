import { useWindowDimensions } from 'react-native';

/** Un celular girado mide entre 320 y 450 dp de alto; una tableta, siempre más. */
const ALTO_MAXIMO_PANTALLA_BAJA = 480;

/** Celular en horizontal: la cabecera, los pasos y los botones se compactan para dejarle el alto al contenido (H-032). */
export function esPantallaBaja(ancho: number, alto: number): boolean {
  return ancho > alto && alto < ALTO_MAXIMO_PANTALLA_BAJA;
}

export function usePantallaBaja(): boolean {
  const { width, height } = useWindowDimensions();
  return esPantallaBaja(width, height);
}
