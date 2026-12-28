import { waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import { useToasts } from './toast';

/** Solo para pruebas: espera que se haya publicado un toast con ese mensaje (texto exacto o expresión). */
export async function esperarToast(mensaje: string | RegExp, tipo: 'exito' | 'error' | 'info' = 'exito') {
  await waitFor(() =>
    expect(useToasts.getState().toasts).toContainEqual(
      expect.objectContaining({ tipo, mensaje: typeof mensaje === 'string' ? mensaje : expect.stringMatching(mensaje) }),
    ),
  );
}

/** Solo para pruebas: vacía la pila de toasts entre casos. */
export function limpiarToasts() {
  useToasts.setState({ toasts: [] });
}
