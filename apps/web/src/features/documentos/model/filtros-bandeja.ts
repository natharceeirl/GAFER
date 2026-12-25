import type { EstadoDocumento } from '@gafer/contracts';
import { codigoDocumentoVisible } from '@gafer/contracts';
import type { DocumentoFila, TipoDocumentoApi } from './documento-mapper';

/**
 * Filtros de la lista de Documentos. El API devuelve la lista completa (sin paginar), así que se filtra en el
 * navegador: los conteos por estado y las opciones de cliente salen de los mismos datos.
 */
export interface FiltrosBandeja {
  estado: 'TODOS' | EstadoDocumento;
  tipo: 'TODOS' | TipoDocumentoApi;
  /** Vacío: todos los clientes. */
  clienteId: string;
  /** `YYYY-MM-DD`, inclusive; vacío: sin límite. */
  desde: string;
  hasta: string;
  /** Busca en código, cliente y sede. */
  texto: string;
}

export const FILTROS_VACIOS: FiltrosBandeja = { estado: 'TODOS', tipo: 'TODOS', clienteId: '', desde: '', hasta: '', texto: '' };

export type ConteoEstados = Record<'TODOS' | EstadoDocumento, number>;

/** Minúsculas y sin tildes, para buscar «almacen» y encontrar «Almacén». */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Documentos que cumplen todos los filtros, en el orden recibido. */
export function filtrarDocumentos(documentos: readonly DocumentoFila[], filtros: FiltrosBandeja): DocumentoFila[] {
  const texto = normalizar(filtros.texto);
  return documentos.filter(
    (d) =>
      (filtros.estado === 'TODOS' || d.estado === filtros.estado) &&
      (filtros.tipo === 'TODOS' || d.tipo === filtros.tipo) &&
      (!filtros.clienteId || d.clienteId === filtros.clienteId) &&
      (!filtros.desde || d.fecha >= filtros.desde) &&
      (!filtros.hasta || d.fecha <= filtros.hasta) &&
      (!texto || normalizar(`${codigoDocumentoVisible(d.codigo)} ${d.cliente} ${d.proyecto}`).includes(texto)),
  );
}

/** Cuántos documentos hay en cada estado, más el total. */
export function contarPorEstado(documentos: readonly DocumentoFila[]): ConteoEstados {
  const conteo: ConteoEstados = { TODOS: 0, BORRADOR: 0, CERRADO: 0, ENVIADO_A_REVISION: 0, OBSERVADO: 0, APROBADO: 0, ENVIADO: 0, ANULADO: 0 };
  for (const d of documentos) {
    conteo.TODOS += 1;
    conteo[d.estado] += 1;
  }
  return conteo;
}

/** Si la barra de filtros tiene algo que limpiar (el estado se elige con los chips y no cuenta). */
export function hayFiltrosActivos(filtros: FiltrosBandeja): boolean {
  return filtros.tipo !== 'TODOS' || filtros.clienteId !== '' || filtros.desde !== '' || filtros.hasta !== '' || filtros.texto.trim() !== '';
}

/** Clientes presentes en la lista, sin repetir y en orden alfabético: opciones del filtro de cliente. */
export function clientesDeDocumentos(documentos: readonly DocumentoFila[]): Array<{ id: string; nombre: string }> {
  const porId = new Map<string, string>();
  for (const d of documentos) if (!porId.has(d.clienteId)) porId.set(d.clienteId, d.cliente);
  return [...porId].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
