import {
  AtkinsonHyperlegible_400Regular,
  AtkinsonHyperlegible_700Bold,
} from '@expo-google-fonts/atkinson-hyperlegible';
import { FUENTE_NEGRITA, FUENTE_NORMAL } from './tipografia';

/**
 * Mapa para useFonts. Va aparte de tipografia.ts para que los componentes (y sus pruebas) no importen
 * los archivos .ttf; solo App.tsx lo carga.
 */
export const FUENTES_APP = {
  [FUENTE_NORMAL]: AtkinsonHyperlegible_400Regular,
  [FUENTE_NEGRITA]: AtkinsonHyperlegible_700Bold,
};
