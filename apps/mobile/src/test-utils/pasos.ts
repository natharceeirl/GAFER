import { pasoDeBloque, pasosCampo, type ClavePasoCampo } from '../features/operaciones/ui/campo/pasos';

interface RuntimeConTestId {
  getByTestId: (testID: string) => { props: Record<string, unknown> };
}

/** Abre el modal con la lista de pasos desde la franja de progreso. */
export function abrirListaPasos(runtime: RuntimeConTestId): void {
  (runtime.getByTestId('progreso-pasos').props.onPress as () => void)();
}

/** Salta al paso `n` usando la lista de pasos, como lo haría el técnico. */
export function irAlPaso(runtime: RuntimeConTestId, n: number): void {
  abrirListaPasos(runtime);
  (runtime.getByTestId(`paso-fila-${n}`).props.onPress as () => void)();
}

/** Abre un paso del formulario de campo por su clave. */
export function irAPasoCampo(runtime: RuntimeConTestId, clave: ClavePasoCampo, esDrt = false): void {
  const numero = pasoDeBloque(pasosCampo(false, esDrt), clave);
  if (numero === null) throw new Error(`El formulario no tiene el paso ${clave}.`);
  irAlPaso(runtime, numero);
}

/** Avanza al siguiente paso usando el botón "Siguiente". */
export function siguientePaso(runtime: RuntimeConTestId): void {
  (runtime.getByTestId('boton-paso-siguiente').props.onPress as () => void)();
}

/** Retrocede al paso anterior usando el botón "Anterior". */
export function pasoAnterior(runtime: RuntimeConTestId): void {
  (runtime.getByTestId('boton-paso-anterior').props.onPress as () => void)();
}
