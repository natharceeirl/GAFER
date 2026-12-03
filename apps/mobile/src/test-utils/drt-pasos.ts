interface RuntimeConTestId {
  getByTestId: (testID: string) => { props: Record<string, unknown> };
}

/** Salta al paso `n` del acta DRT usando la lista de pasos, como lo haría el técnico. */
export function irAlPaso(runtime: RuntimeConTestId, n: number): void {
  (runtime.getByTestId('progreso-pasos').props.onPress as () => void)();
  (runtime.getByTestId(`paso-fila-${n}`).props.onPress as () => void)();
}
