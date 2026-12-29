import { useCallback, useSyncExternalStore } from 'react';

/** Si la consulta de medios se cumple ahora (p. ej. pantalla ancha), y se actualiza al cambiar el tamaño. */
export function useCoincideMedia(consulta: string): boolean {
  const suscribir = useCallback(
    (avisar: () => void) => {
      const lista = window.matchMedia(consulta);
      lista.addEventListener('change', avisar);
      return () => lista.removeEventListener('change', avisar);
    },
    [consulta],
  );
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(consulta).matches,
    () => false,
  );
}
