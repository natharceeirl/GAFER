import type {
  TecnicoProgramable,
  TecnicosProgramablesResponse,
  VisitaActualizacion,
  VisitaProgramacion,
  VisitaRegistro,
  VisitasPagina,
} from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';

const RUTA = '/operaciones/visitas';
/** Máximo que admite el API por página. */
const POR_PAGINA = 100;

/** Visitas de una fecha, recorriendo todas las páginas (el servidor ya las ordena por hora). */
export async function listarVisitasDelDia(fecha: string): Promise<VisitaProgramacion[]> {
  const items: VisitaProgramacion[] = [];
  let total = 0;
  do {
    const pagina = await apiFetch<VisitasPagina>(RUTA, { consulta: { desde: fecha, hasta: fecha, limit: POR_PAGINA, offset: items.length } });
    total = pagina.total;
    if (pagina.items.length === 0) break;
    items.push(...pagina.items);
  } while (items.length < total);
  return items;
}

export async function listarTecnicosProgramables(): Promise<TecnicoProgramable[]> {
  return (await apiFetch<TecnicosProgramablesResponse>(`${RUTA}/tecnicos`)).tecnicos;
}

export function programarVisita(registro: VisitaRegistro): Promise<VisitaProgramacion> {
  return apiFetch<VisitaProgramacion>(RUTA, { metodo: 'POST', cuerpo: registro });
}

export function actualizarVisita(id: string, cambios: VisitaActualizacion): Promise<VisitaProgramacion> {
  return apiFetch<VisitaProgramacion>(`${RUTA}/${id}`, { metodo: 'PATCH', cuerpo: cambios });
}

export async function cancelarVisita(id: string): Promise<void> {
  await apiFetch(`${RUTA}/${id}`, { metodo: 'DELETE' });
}
