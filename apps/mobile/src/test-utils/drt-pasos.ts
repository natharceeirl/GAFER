import type { ClavePasoCampo } from '../features/operaciones/ui/campo/pasos';
import { irAPasoCampo } from './pasos';

export { irAlPaso, abrirListaPasos, siguientePaso, pasoAnterior } from './pasos';

/** Navega en el formulario unificado DRT. El acta antigua sigue usando sus números. */
export function irAPasoCampoDrt(runtime: Parameters<typeof irAPasoCampo>[0], clave: ClavePasoCampo): void {
  irAPasoCampo(runtime, clave, true);
}
