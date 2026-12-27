/** getByLabelText incluye el asterisco decorativo de Campo aunque tenga aria-hidden. */
export function sinMarcaObligatoria(etiqueta: string) {
  return etiqueta.replace(/\*$/, '').trim();
}
