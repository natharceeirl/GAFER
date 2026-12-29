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
 * Eventos de un solo campo (CORREGIR_CONTENIDO, SELECCIONAR_CONTENIDO_PDF y otros) guardan `{ campo, valor }` en el
 * valor anterior y en el nuevo. Se reconocen cuando cada payload presente solo tiene esas claves y nombra el campo.
 */
function esCampoValor(payload: Valores): boolean {
  if (payload === null) return true;
  const claves = Object.keys(payload);
  return typeof payload.campo === 'string' && claves.every((c) => c === 'campo' || c === 'valor');
}

/**
 * Compara el valor anterior y el nuevo de un evento de auditoría campo por campo (GAF-75), en orden alfabético.
 * Un campo que solo está en el nuevo es "agregado"; uno que solo está en el anterior, "quitado". Un evento de un
 * solo campo (`{ campo, valor }`) es una única fila con el nombre del campo; un valor ausente cuenta como vacío.
 */
export function diferenciasDeEvento(anterior: Valores, nuevo: Valores): FilaDiferencia[] {
  if ((anterior !== null || nuevo !== null) && esCampoValor(anterior) && esCampoValor(nuevo)) {
    const campo = String((nuevo ?? anterior)?.campo);
    const valorAntes = anterior?.valor ?? null;
    const valorDespues = nuevo?.valor ?? null;
    return [{ campo, anterior: valorAntes, nuevo: valorDespues, cambio: igual(valorAntes, valorDespues) ? 'igual' : 'modificado' }];
  }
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

/** Cómo se muestra el nombre de cada propiedad de un objeto. */
type NombrarClave = (clave: string) => string;

const VACIO = '(vacío)';

function esVacio(valor: unknown): boolean {
  if (valor === null || valor === undefined || valor === '') return true;
  if (Array.isArray(valor)) return valor.length === 0;
  return typeof valor === 'object' && Object.keys(valor).length === 0;
}

/** Un valor en una sola línea: listas separadas por coma y objetos como "clave: valor; clave: valor". */
function enLinea(valor: unknown, clave: NombrarClave): string {
  if (esVacio(valor)) return VACIO;
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (Array.isArray(valor)) return valor.map((v) => enLinea(v, clave)).join(', ');
  if (typeof valor === 'object') {
    return Object.entries(valor as Record<string, unknown>)
      .map(([k, v]) => `${clave(k)}: ${enLinea(v, clave)}`)
      .join('; ');
  }
  return String(valor);
}

/**
 * Texto legible de un valor del evento: un objeto, una línea "clave: valor" por propiedad; una lista de objetos, un
 * elemento por línea; una lista simple, separada por comas. Se muestra con los saltos de línea respetados.
 */
export function textoDeValor(valor: unknown, clave: NombrarClave = (k) => k): string {
  if (esVacio(valor)) return VACIO;
  if (Array.isArray(valor)) {
    return valor.some((v) => typeof v === 'object' && v !== null) ? valor.map((v) => `• ${enLinea(v, clave)}`).join('\n') : enLinea(valor, clave);
  }
  if (typeof valor === 'object' && valor !== null) {
    return Object.entries(valor as Record<string, unknown>)
      .map(([k, v]) => `${clave(k)}: ${enLinea(v, clave)}`)
      .join('\n');
  }
  return enLinea(valor, clave);
}
