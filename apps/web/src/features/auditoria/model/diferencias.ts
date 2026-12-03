export type TipoCambio = 'agregado' | 'quitado' | 'modificado' | 'igual';

export interface FilaDiferencia {
  campo: string;
  anterior: unknown;
  nuevo: unknown;
  cambio: TipoCambio;
}

type Valores = Record<string, unknown> | null;

function igual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Compara el valor anterior y el nuevo de un evento de auditoría campo por campo (GAF-75), en orden alfabético.
 * Un campo que solo está en el nuevo es "agregado"; uno que solo está en el anterior, "quitado".
 */
export function diferenciasDeEvento(anterior: Valores, nuevo: Valores): FilaDiferencia[] {
  const antes = anterior ?? {};
  const despues = nuevo ?? {};
  const campos = Array.from(new Set([...Object.keys(antes), ...Object.keys(despues)])).sort((a, b) => a.localeCompare(b));

  return campos.map((campo) => {
    const enAntes = campo in antes;
    const enDespues = campo in despues;
    const valorAntes = enAntes ? antes[campo] : null;
    const valorDespues = enDespues ? despues[campo] : null;
    let cambio: TipoCambio = 'modificado';
    if (!enAntes) cambio = 'agregado';
    else if (!enDespues) cambio = 'quitado';
    else if (igual(valorAntes, valorDespues)) cambio = 'igual';
    return { campo, anterior: valorAntes, nuevo: valorDespues, cambio };
  });
}

/** Texto legible de un valor del evento. */
export function textoDeValor(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '(vacío)';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (typeof valor === 'object') return JSON.stringify(valor);
  return String(valor);
}
