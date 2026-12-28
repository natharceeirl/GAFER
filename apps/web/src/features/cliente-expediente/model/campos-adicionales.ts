/**
 * Spec §7.1: "Campos adicionales: el Administrador puede agregar campos personalizados por cliente sin programar". Se
 * guardan en `camposExtra` del cliente (JSONB) como pares nombre → texto. La anticipación de la alerta de vencimiento
 * vive en la misma bolsa con un nombre reservado; los valores que no son texto, número ni sí/no no se editan aquí y se
 * conservan tal cual.
 */

export interface CampoAdicional {
  clave: string;
  valor: string;
}

export const LARGO_MAXIMO_CLAVE_CAMPO = 50;
export const LARGO_MAXIMO_VALOR_CAMPO = 300;

/** Nombres que usa el sistema dentro de `camposExtra`: no se ofrecen como campos adicionales. */
export const CLAVES_CONTACTOS_ADICIONALES = ['telefonosAdicionales', 'correosAdicionales'] as const;
export type ClaveContactoAdicional = (typeof CLAVES_CONTACTOS_ADICIONALES)[number];
export type ContactosAdicionales = Partial<Record<ClaveContactoAdicional, string[]>>;

export const CLAVES_RESERVADAS = ['anticipacionAlertaDias', ...CLAVES_CONTACTOS_ADICIONALES] as const;

const reservada = (clave: string) => (CLAVES_RESERVADAS as readonly string[]).includes(clave);
const editable = (valor: unknown): valor is string | number | boolean =>
  typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean';

export function contactosAdicionalesDe(extra: Record<string, unknown> | ContactosAdicionales | undefined): ContactosAdicionales {
  const contactos: ContactosAdicionales = {};
  for (const clave of CLAVES_CONTACTOS_ADICIONALES) {
    const valor = extra?.[clave];
    if (!Array.isArray(valor)) continue;
    const lista = valor.filter((entrada): entrada is string => typeof entrada === 'string').map((entrada) => entrada.trim()).filter(Boolean);
    if (lista.length > 0) contactos[clave] = lista;
  }
  return contactos;
}

export function camposAdicionalesDe(camposExtra: Record<string, unknown> | undefined): {
  editables: CampoAdicional[];
  ocultos: Record<string, unknown>;
} {
  const editables: CampoAdicional[] = [];
  const ocultos: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(camposExtra ?? {})) {
    if (reservada(clave)) continue;
    if (editable(valor)) editables.push({ clave, valor: String(valor) });
    else ocultos[clave] = valor;
  }
  return { editables, ocultos };
}

export function camposExtraDe(campos: readonly CampoAdicional[], ocultos: Record<string, unknown>, anticipacionAlertaDias: number): Record<string, unknown> {
  const extra: Record<string, unknown> = { ...ocultos };
  for (const { clave, valor } of campos) extra[clave.trim()] = valor.trim();
  extra.anticipacionAlertaDias = anticipacionAlertaDias;
  return extra;
}

/** Primer problema de la lista, o `undefined` si está bien. */
export function validarCamposAdicionales(campos: readonly CampoAdicional[]): string | undefined {
  const vistos = new Set<string>();
  for (const { clave, valor } of campos) {
    const nombre = clave.trim();
    if (nombre === '' || valor.trim() === '') return 'Cada campo adicional necesita un nombre y un valor.';
    if (nombre.length > LARGO_MAXIMO_CLAVE_CAMPO) return `El nombre de un campo admite hasta ${LARGO_MAXIMO_CLAVE_CAMPO} caracteres.`;
    if (valor.trim().length > LARGO_MAXIMO_VALOR_CAMPO) return `El valor de un campo admite hasta ${LARGO_MAXIMO_VALOR_CAMPO} caracteres.`;
    if (reservada(nombre)) return `«${nombre}» es un nombre reservado del sistema.`;
    const normal = nombre.toLowerCase();
    if (vistos.has(normal)) return `El campo «${nombre}» está repetido.`;
    vistos.add(normal);
  }
  return undefined;
}
