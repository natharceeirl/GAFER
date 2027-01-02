import { useEffect, useState } from 'react';

/** Formularios abiertos con cambios sin guardar, cada uno con su ámbito (si lo indicó). */
const pendientes = new Map<symbol, string | undefined>();

export const MENSAJE_CERRAR_VENTANA = 'Si cierra esta ventana se perderá lo que escribió.';

export interface SalidaPedida {
  continuar: () => void;
  /** Qué se perderá; sin él, el aviso habla de salir de la pantalla. */
  mensaje?: string;
}

/** Lo pone el aviso montado en el armazón. */
let preguntar: ((salida: SalidaPedida) => void) | null = null;

export function registrarAviso(mostrar: (salida: SalidaPedida) => void): () => void {
  preguntar = mostrar;
  return () => {
    if (preguntar === mostrar) preguntar = null;
  };
}

/** Sin `ambito` cuentan todos los formularios abiertos; con él, solo los de esa ventana o lista. */
export function hayCambiosSinGuardar(ambito?: string): boolean {
  return ambito === undefined ? pendientes.size > 0 : [...pendientes.values()].includes(ambito);
}

/**
 * Todo lo que la persona elige y descarta un formulario pasa por aquí: con cambios sin guardar, primero pregunta. Lo que
 * ocurre después de guardar no la necesita.
 */
export function confirmarSalida(continuar: () => void, { ambito, mensaje }: { ambito?: string; mensaje?: string } = {}): void {
  if (preguntar && hayCambiosSinGuardar(ambito)) preguntar({ continuar, mensaje });
  else continuar();
}

/** Al cerrar o recargar la pestaña, el navegador muestra su propio aviso. */
function avisarCierre(evento: BeforeUnloadEvent) {
  evento.preventDefault();
  // Navegadores que todavía no atienden preventDefault.
  evento.returnValue = true;
}

/** Mientras `pendiente` sea verdadero, salir pide confirmación. Al cerrarse el formulario deja de contar. */
export function useAvisarCambios(pendiente: boolean, ambito?: string): void {
  useEffect(() => {
    if (!pendiente) return undefined;
    const marca = Symbol('formulario');
    if (pendientes.size === 0) window.addEventListener('beforeunload', avisarCierre);
    pendientes.set(marca, ambito);
    return () => {
      pendientes.delete(marca);
      if (pendientes.size === 0) window.removeEventListener('beforeunload', avisarCierre);
    };
  }, [pendiente, ambito]);
}

/**
 * Avisa si `datos` difiere de lo que tenía el formulario al abrirse. Devuelve cómo dar por guardado lo que quede en
 * pantalla, para los formularios que siguen abiertos después de guardar.
 */
export function useCambiosSinGuardar(datos: unknown, ambito?: string): () => void {
  const actual = JSON.stringify(datos);
  const [guardado, setGuardado] = useState<string | null>(actual);
  // `null`: lo que muestre el formulario en este dibujo es lo guardado, aunque al guardar haya vaciado algún campo.
  if (guardado === null) setGuardado(actual);
  useAvisarCambios(guardado !== null && actual !== guardado, ambito);
  return () => setGuardado(null);
}
