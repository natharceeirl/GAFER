import type { Mock } from 'vitest';
import type { ActividadTecnico, ResumenClienteFila } from '@gafer/contracts';

export const TECNICO_ID = '55555555-5555-4555-8555-555555555555';
export const OTRO_TECNICO_ID = '66666666-6666-4666-8666-666666666666';

export function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

export function filaCliente(cambios: Partial<ResumenClienteFila> = {}): ResumenClienteFila {
  return {
    clienteId: '11111111-1111-4111-8111-111111111111',
    codigoCorto: 'KALLPA',
    razonSocial: 'Kallpa Energía S.A.',
    ultimoServicio: '2026-11-10',
    proximaVisita: '2026-11-25',
    proximoVencimiento: '2026-12-10',
    visitasProgramadas: 4,
    visitasEjecutadas: 3,
    cumplimiento: 75,
    ...cambios,
  };
}

export function filaTecnico(cambios: Partial<ActividadTecnico> = {}): ActividadTecnico {
  return {
    tecnicoId: TECNICO_ID,
    tecnicoNombre: 'Juan Perez Gomez',
    visitasProgramadas: 4,
    visitasEjecutadas: 3,
    cumplimiento: 75,
    inspeccionesCerradas: 5,
    inspeccionesAbiertas: 1,
    ...cambios,
  };
}

interface Respuestas {
  clientes?: Response;
  actividades?: Response;
  tecnicos?: Response;
}

/** Responde las rutas de estadísticas (GAF-71) y la lista de técnicos de programación. */
export function simularApiEstadisticas(
  fetchMock: Mock,
  datos: { clientes?: ResumenClienteFila[]; tecnicos?: ActividadTecnico[]; respuestas?: Respuestas } = {},
) {
  fetchMock.mockImplementation(async (entrada: RequestInfo | URL) => {
    const url = new URL(String(entrada));
    const consulta = Object.fromEntries(url.searchParams.entries());
    if (url.pathname.endsWith('/estadisticas/clientes/resumen')) {
      return datos.respuestas?.clientes ?? json(200, { desde: consulta.desde, hasta: consulta.hasta, clientes: datos.clientes ?? [] });
    }
    if (url.pathname.endsWith('/estadisticas/actividades')) {
      const tecnicos = (datos.tecnicos ?? []).filter((t) => !consulta.tecnicoId || t.tecnicoId === consulta.tecnicoId);
      return datos.respuestas?.actividades ?? json(200, { desde: consulta.desde, hasta: consulta.hasta, tecnicos });
    }
    if (url.pathname.endsWith('/operaciones/visitas/tecnicos')) {
      return (
        datos.respuestas?.tecnicos ??
        json(200, {
          tecnicos: [
            { id: TECNICO_ID, nombreCompleto: 'Juan Perez Gomez' },
            { id: OTRO_TECNICO_ID, nombreCompleto: 'Ana Torres Ruiz' },
          ],
        })
      );
    }
    return json(404, { statusCode: 404, message: 'Ruta no simulada' });
  });
}

/** Parámetros de consulta de las llamadas a una ruta. */
export function consultasA(fetchMock: Mock, ruta: string): URLSearchParams[] {
  return fetchMock.mock.calls.map((c) => new URL(String(c[0]))).filter((u) => u.pathname.endsWith(ruta)).map((u) => u.searchParams);
}
