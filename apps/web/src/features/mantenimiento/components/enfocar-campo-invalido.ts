/** Espera que el formulario refleje los errores del envío antes de buscar el primer control. */
export function enfocarCampoInvalido(formulario: HTMLFormElement) {
  requestAnimationFrame(() => {
    const campo = formulario.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)');
    if (!campo) return;
    campo.focus({ preventScroll: true });
    campo.scrollIntoView?.({ block: 'center' });
  });
}
