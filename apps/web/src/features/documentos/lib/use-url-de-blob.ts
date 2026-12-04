import { useEffect, useState } from 'react';

/**
 * URL de objeto (`blob:`) para mostrar un archivo descargado con el token (p. ej. el PDF en un iframe). Se revoca al
 * cambiar el blob o al desmontar, para no retener el archivo en memoria.
 */
export function useUrlDeBlob(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return undefined;
    }
    const creada = URL.createObjectURL(blob);
    setUrl(creada);
    return () => URL.revokeObjectURL(creada);
  }, [blob]);

  return url;
}
