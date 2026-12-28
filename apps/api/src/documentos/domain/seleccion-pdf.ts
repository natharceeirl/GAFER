/**
 * Qué lleva el PDF final del informe (Spec §4, §6.1, §9): antes de aprobar, el Administrador o el Supervisor elige qué
 * anexos de la biblioteca de cada insumo se adjuntan (ficha técnica, MSDS, resolución) y hasta 20 fotografías, en el
 * orden en que se imprimen. Sin selección guardada, el PDF lleva todos los anexos disponibles y las primeras 20
 * fotografías por orden de captura (lo de siempre). La selección se guarda aparte y se aplica al generar el PDF.
 */
import {
  MAX_FOTOS_PDF_INFORME,
  NOMBRES_ANEXO_INSUMO,
  TIPOS_ANEXO_INSUMO,
  type SeleccionPdfInforme,
  type TipoAnexoInsumo,
} from '@gafer/contracts';
import type { AnexoConInsumo } from './contenido-pdf-inspeccion';
import {
  CorreccionNoPermitidaError,
  motivoNoCorregible,
  RolSinCorreccionError,
  type DiferenciaContenido,
} from './correccion-contenido';
import type { EstadoDocumento } from './documento';
import type { TipoDocumento } from './ports/numerador-correlativo.port';
import type { AnexoInsumoPdf } from './ports/pdf.ports';

/** Selección guardada. Solo lo que se aparta de lo de siempre. */
export interface SeleccionPdf {
  incluirLicenciaSanitaria: boolean;
  /** Por id de insumo, los anexos disponibles que no se adjuntan. */
  anexosExcluidos: Record<string, TipoAnexoInsumo[]>;
  /** Ids de las fotografías, en el orden del PDF; `null` = las primeras 20 por orden de captura. */
  fotos: string[] | null;
}

export const SELECCION_POR_DEFECTO: SeleccionPdf = Object.freeze({
  incluirLicenciaSanitaria: true,
  anexosExcluidos: Object.freeze({}),
  fotos: null,
});

/** Una fotografía de la inspección, en orden de captura, con la etiqueta que se muestra ("Foto 3"). */
export interface FotoSeleccionable {
  id: string;
  etiqueta: string;
}

/** Se eligió un insumo, anexo o fotografía que no es del informe (400). */
export class SeleccionInvalidaError extends Error {}

const ROLES_SELECCION = ['ADMINISTRADOR', 'SUPERVISOR'];

export function exigirSeleccionPermitida(
  documento: { tipo: TipoDocumento; estado: EstadoDocumento; inspeccionId: string | null },
  rol: string,
): void {
  if (!ROLES_SELECCION.includes(rol)) {
    throw new RolSinCorreccionError('Solo el Administrador o el Supervisor pueden elegir los anexos y las fotografías del PDF');
  }
  const motivo = motivoNoSeleccionable(documento);
  if (motivo) throw new CorreccionNoPermitidaError(motivo);
}

/** Motivo por el que no se puede cambiar la selección, o `null` si se puede (mismos estados que la corrección). */
export function motivoNoSeleccionable(documento: { tipo: TipoDocumento; estado: EstadoDocumento }): string | null {
  if (documento.tipo !== 'INFORME') return 'Solo el informe de servicio permite elegir anexos y fotografías';
  return motivoNoCorregible(documento);
}

/** Anexos que el insumo tiene en la biblioteca, en el orden del PDF. */
export function disponiblesDe({ anexo }: AnexoConInsumo): TipoAnexoInsumo[] {
  return TIPOS_ANEXO_INSUMO.filter((tipo) => anexo.claves[tipo] !== null);
}

function excluidosDe(item: AnexoConInsumo, seleccion: SeleccionPdf): TipoAnexoInsumo[] {
  const excluidos = item.insumoId ? seleccion.anexosExcluidos[item.insumoId] ?? [] : [];
  return disponiblesDe(item).filter((tipo) => excluidos.includes(tipo));
}

/** Anexos que se adjuntan al PDF. Un insumo sin id (registro antiguo) siempre lleva todos. */
export function incluidosDe(item: AnexoConInsumo, seleccion: SeleccionPdf): TipoAnexoInsumo[] {
  const excluidos = excluidosDe(item, seleccion);
  return disponiblesDe(item).filter((tipo) => !excluidos.includes(tipo));
}

/** Anexos del PDF con lo excluido marcado; sin exclusiones quedan como siempre. */
export function aplicarSeleccionAnexos(anexos: readonly AnexoConInsumo[], seleccion: SeleccionPdf): AnexoInsumoPdf[] {
  return anexos.map((item) => {
    const excluidos = excluidosDe(item, seleccion);
    return excluidos.length ? { ...item.anexo, excluidos } : item.anexo;
  });
}

/** Ids de las fotografías del PDF, en su orden. Una elegida que ya no es de la inspección se ignora. */
export function fotosDelPdf(fotos: readonly { id: string }[], seleccion: SeleccionPdf): string[] {
  if (seleccion.fotos === null) return fotos.slice(0, MAX_FOTOS_PDF_INFORME).map((f) => f.id);
  const existentes = new Set(fotos.map((f) => f.id));
  return seleccion.fotos.filter((id) => existentes.has(id)).slice(0, MAX_FOTOS_PDF_INFORME);
}

/** Aplica la solicitud sobre lo guardado. Lo que la solicitud no trae se conserva. */
export function construirSeleccion(
  actual: SeleccionPdf,
  solicitud: SeleccionPdfInforme,
  anexos: readonly AnexoConInsumo[],
  fotos: readonly FotoSeleccionable[],
): SeleccionPdf {
  const anexosExcluidos = { ...actual.anexosExcluidos };
  for (const { insumoId, incluidos } of solicitud.anexos ?? []) {
    const item = anexos.find((a) => a.insumoId === insumoId);
    if (!item) throw new SeleccionInvalidaError('El insumo elegido no figura entre los insumos consumidos del informe');
    const disponibles = disponiblesDe(item);
    const faltante = incluidos.find((tipo) => !disponibles.includes(tipo));
    if (faltante) {
      throw new SeleccionInvalidaError(
        `${item.anexo.producto || 'El insumo'} no tiene ${NOMBRES_ANEXO_INSUMO[faltante].toLowerCase()} en la biblioteca de anexos`,
      );
    }
    const excluidos = disponibles.filter((tipo) => !incluidos.includes(tipo));
    if (excluidos.length) anexosExcluidos[insumoId] = excluidos;
    else delete anexosExcluidos[insumoId];
  }
  let elegidas = actual.fotos;
  if (solicitud.fotosSeleccionadas !== undefined) {
    elegidas = solicitud.fotosSeleccionadas;
    const existentes = new Set(fotos.map((f) => f.id));
    if (elegidas?.some((id) => !existentes.has(id))) {
      throw new SeleccionInvalidaError('La fotografía elegida no pertenece a la inspección de este informe');
    }
  }
  return {
    incluirLicenciaSanitaria: solicitud.incluirLicenciaSanitaria ?? actual.incluirLicenciaSanitaria,
    anexosExcluidos,
    fotos: elegidas ? [...elegidas] : null,
  };
}

function vistaAnexos(item: AnexoConInsumo, incluidos: TipoAnexoInsumo[]) {
  return { insumoId: item.insumoId, producto: item.anexo.producto, incluidos };
}

function vistaFotos(ids: string[], fotos: readonly FotoSeleccionable[]) {
  return ids.map((id) => ({ id, etiqueta: fotos.find((f) => f.id === id)?.etiqueta ?? id }));
}

const iguales = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Lo que cambia en el PDF: licencia sanitaria, anexos por insumo y lista de fotografías. */
export function diferenciasSeleccion(
  antes: SeleccionPdf,
  despues: SeleccionPdf,
  anexos: readonly AnexoConInsumo[],
  fotos: readonly FotoSeleccionable[],
): DiferenciaContenido[] {
  const cambios: DiferenciaContenido[] = [];
  if (antes.incluirLicenciaSanitaria !== despues.incluirLicenciaSanitaria) {
    cambios.push({
      campo: 'incluirLicenciaSanitaria',
      anterior: antes.incluirLicenciaSanitaria,
      nuevo: despues.incluirLicenciaSanitaria,
      original: SELECCION_POR_DEFECTO.incluirLicenciaSanitaria,
    });
  }
  for (const item of anexos) {
    if (!item.insumoId) continue;
    const anterior = incluidosDe(item, antes);
    const nuevo = incluidosDe(item, despues);
    if (iguales(anterior, nuevo)) continue;
    cambios.push({
      campo: 'anexos',
      anterior: vistaAnexos(item, anterior),
      nuevo: vistaAnexos(item, nuevo),
      original: vistaAnexos(item, disponiblesDe(item)),
    });
  }
  const fotosAntes = fotosDelPdf(fotos, antes);
  const fotosDespues = fotosDelPdf(fotos, despues);
  if (!iguales(fotosAntes, fotosDespues)) {
    cambios.push({
      campo: 'fotosSeleccionadas',
      anterior: vistaFotos(fotosAntes, fotos),
      nuevo: vistaFotos(fotosDespues, fotos),
      original: vistaFotos(fotosDelPdf(fotos, SELECCION_POR_DEFECTO), fotos),
    });
  }
  return cambios;
}
