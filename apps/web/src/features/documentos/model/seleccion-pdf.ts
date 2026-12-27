import {
  NOMBRES_ANEXO_INSUMO,
  TIPOS_ANEXO_INSUMO,
  type EdicionSeleccionPdfInforme,
  type SeleccionPdfInforme,
  type TipoAnexoInsumo,
} from '@gafer/contracts';

/** Lo que se edita: anexos por insumo, fotografías en el orden del PDF y si se volvió al orden de captura. */
export interface FormularioSeleccion {
  incluirLicenciaSanitaria: boolean;
  anexos: Record<string, TipoAnexoInsumo[]>;
  fotos: string[];
  restablecida: boolean;
}

export function formularioSeleccion(e: EdicionSeleccionPdfInforme): FormularioSeleccion {
  return {
    incluirLicenciaSanitaria: e.incluirLicenciaSanitaria,
    anexos: Object.fromEntries(e.anexos.flatMap((a) => (a.insumoId ? [[a.insumoId, [...a.incluidos]]] : []))),
    fotos: [...e.fotos.fotosSeleccionadas],
    restablecida: false,
  };
}

const enOrden = (tipos: readonly TipoAnexoInsumo[]) => TIPOS_ANEXO_INSUMO.filter((t) => tipos.includes(t));
const iguales = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function agregarFoto(f: FormularioSeleccion, id: string, maximo: number): FormularioSeleccion {
  if (f.fotos.includes(id) || f.fotos.length >= maximo) return f;
  return { ...f, fotos: [...f.fotos, id], restablecida: false };
}

export function quitarFoto(f: FormularioSeleccion, id: string): FormularioSeleccion {
  return { ...f, fotos: f.fotos.filter((x) => x !== id), restablecida: false };
}

export function moverFoto(f: FormularioSeleccion, indice: number, delta: -1 | 1): FormularioSeleccion {
  const destino = indice + delta;
  if (destino < 0 || destino >= f.fotos.length) return f;
  const fotos = [...f.fotos];
  [fotos[indice], fotos[destino]] = [fotos[destino], fotos[indice]];
  return { ...f, fotos, restablecida: false };
}

/** Las primeras por orden de captura, como el PDF sin selección. */
export function restablecerFotos(f: FormularioSeleccion, e: EdicionSeleccionPdfInforme): FormularioSeleccion {
  return { ...f, fotos: e.fotos.disponibles.slice(0, e.fotos.maximo).map((x) => x.id), restablecida: true };
}

/** Solo lo que cambia, con la versión leída; `null` si no hay nada que guardar. */
export function solicitudDelFormulario(f: FormularioSeleccion, e: EdicionSeleccionPdfInforme): SeleccionPdfInforme | null {
  const anexos = e.anexos.flatMap((a) => {
    if (!a.insumoId) return [];
    const incluidos = enOrden(f.anexos[a.insumoId] ?? []);
    return iguales(incluidos, enOrden(a.incluidos)) ? [] : [{ insumoId: a.insumoId, incluidos }];
  });
  const solicitud: SeleccionPdfInforme = { version: e.version };
  if (f.incluirLicenciaSanitaria !== e.incluirLicenciaSanitaria) solicitud.incluirLicenciaSanitaria = f.incluirLicenciaSanitaria;
  if (anexos.length) solicitud.anexos = anexos;
  if (f.restablecida) {
    if (e.fotos.personalizada) solicitud.fotosSeleccionadas = null;
  } else if (!iguales(f.fotos, e.fotos.fotosSeleccionadas)) {
    solicitud.fotosSeleccionadas = f.fotos;
  }
  return Object.keys(solicitud).length > 1 ? solicitud : null;
}

export const ETIQUETAS_CAMBIO_SELECCION: Record<string, string> = {
  incluirLicenciaSanitaria: 'Licencia sanitaria de GAFER',
  anexos: 'Anexos del PDF',
  fotosSeleccionadas: 'Fotografías del PDF',
};

/** Valor anterior o nuevo de un cambio de la auditoría, en palabras. */
export function textoValorSeleccion(campo: string, valor: unknown): string {
  if (campo === 'incluirLicenciaSanitaria' && typeof valor === 'boolean') return valor ? 'Incluida' : 'Excluida';
  if (campo === 'anexos' && valor && typeof valor === 'object' && !Array.isArray(valor)) {
    const { producto, incluidos } = valor as { producto?: string; incluidos?: TipoAnexoInsumo[] };
    const lista = (incluidos ?? []).map((t) => NOMBRES_ANEXO_INSUMO[t] ?? t);
    return `${producto || 'Insumo'}: ${lista.length ? lista.join(', ') : 'ninguno'}`;
  }
  if (campo === 'fotosSeleccionadas' && Array.isArray(valor)) {
    return valor.length ? valor.map((f) => (f as { etiqueta?: string }).etiqueta ?? '').join(', ') : 'ninguna';
  }
  return valor === null || valor === undefined ? '—' : String(valor);
}
