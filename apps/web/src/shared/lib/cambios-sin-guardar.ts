import { useEffect, useRef, useState } from 'react';

/** Formularios abiertos con cambios sin guardar. El menú lo consulta antes de salir de la pantalla. */
const pendientes = new Set<symbol>();

export function hayCambiosSinGuardar(): boolean {
  return pendientes.size > 0;
}

/** Mientras `pendiente` sea verdadero, el menú pide confirmación antes de salir. Al cerrarse el formulario deja de contar. */
export function useAvisarCambios(pendiente: boolean): void {
  useEffect(() => {
    if (!pendiente) return undefined;
    const marca = Symbol('formulario');
    pendientes.add(marca);
    return () => {
      pendientes.delete(marca);
    };
  }, [pendiente]);
}

/**
 * Avisa si `datos` difiere de lo que tenía el formulario al abrirse. Devuelve cómo dar por guardado lo que hay en
 * pantalla, para los formularios que siguen abiertos después de guardar.
 */
export function useCambiosSinGuardar(datos: unknown): () => void {
  const actual = JSON.stringify(datos);
  const [guardado, setGuardado] = useState(actual);
  const ultimo = useRef(actual);
  ultimo.current = actual;
  useAvisarCambios(actual !== guardado);
  return () => setGuardado(ultimo.current);
}
