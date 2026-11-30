import type { Mock } from 'vitest';
import type { EstacionEnMapa, MapaVisita, Plano, VisitaDelPlano } from '@gafer/contracts';

export const PROYECTO_ID = 'a1111111-1111-4111-8111-111111111111';
export const PLANO_ID = 'c1111111-1111-4111-8111-111111111111';
export const VISITA_1 = 'b1111111-1111-4111-8111-111111111111';
export const VISITA_2 = 'b2222222-2222-4222-8222-222222222222';

export function json(status: number, cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });
}

export function planoApi(parcial: Partial<Plano> = {}): Plano {
  return {
    id: PLANO_ID,
    proyectoId: PROYECTO_ID,
    nombre: 'Planta baja',
    puntos: [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 300 },
    ],
    cerrado: true,
    ...parcial,
  };
}

export function visitaApi(parcial: Partial<VisitaDelPlano> = {}): VisitaDelPlano {
  return { visitaId: VISITA_1, fecha: '2026-10-01', estaciones: 1, ...parcial };
}

export function estacionApi(
  parcial: Partial<Omit<EstacionEnMapa, 'estacion'>> & { id?: string; numero?: number; colorAura?: EstacionEnMapa['estacion']['colorAura'] } = {},
): EstacionEnMapa {
  const { id = 'e1111111-1111-4111-8111-111111111111', numero = 1, colorAura = 'SIN_COLOR', ...resto } = parcial;
  return {
    estacion: { id, numero, tipoEstacion: 'CEBO_RATICIDA', colorIcono: 'VERDE', colorAura },
    posicion: { x: 100, y: 80 },
    reubicadaDesde: null,
    instaladaEnVisita: false,
    reubicaciones: [],
    historial: [],
    consumosSeguidos: 0,
    ...resto,
  };
}

export function mapaVisitaApi(parcial: Partial<MapaVisita> = {}): MapaVisita {
  const estaciones = parcial.estaciones ?? [estacionApi({ instaladaEnVisita: true })];
  return {
    planoId: PLANO_ID,
    visitaId: VISITA_1,
    fecha: '2026-10-01',
    estaciones,
    resumen: {
      estaciones: estaciones.length,
      circulos: estaciones.length,
      cuadrados: 0,
      icono: { VERDE: estaciones.length, ROJO: 0 },
      aura: { SIN_COLOR: estaciones.length, VERDE: 0, AMARILLO: 0, NARANJA: 0, ROJO: 0 },
      desde: '2026-10-01',
      hasta: '2026-10-01',
    },
    irradiacion: [],
    ...parcial,
  };
}

interface Inicial {
  planos?: Plano[];
  visitas?: Record<string, VisitaDelPlano[]>;
  mapas?: Record<string, MapaVisita>;
  /** Respuesta forzada para la creación de un plano (p. ej. un 409). */
  crear?: Response;
  /** Respuesta forzada para la lista de planos (p. ej. un 500). */
  listar?: Response;
}

/** Simula `/api/mapa-murino` sobre un `fetch` simulado; crear un plano lo agrega a la lista. */
export function simularApiMapa(fetchMock: Mock, inicial: Inicial = {}) {
  const estado = { planos: inicial.planos ?? [planoApi()], visitas: inicial.visitas ?? {}, mapas: inicial.mapas ?? {} };
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const ruta = new URL(String(url)).pathname.replace(/^\/api/, '');
    const metodo = init?.method ?? 'GET';
    const planos = ruta.match(/^\/mapa-murino\/proyectos\/([^/]+)\/planos$/);
    if (planos && metodo === 'POST') {
      if (inicial.crear) return inicial.crear;
      const cuerpo = JSON.parse(String(init?.body));
      const nuevo = planoApi({ ...cuerpo, id: `c${estado.planos.length + 2}111111-1111-4111-8111-111111111111`, proyectoId: planos[1] });
      estado.planos = [...estado.planos, nuevo];
      return json(201, nuevo);
    }
    if (planos && metodo === 'GET') return inicial.listar ?? json(200, estado.planos.filter((p) => p.proyectoId === planos[1]));
    const visitas = ruta.match(/^\/mapa-murino\/planos\/([^/]+)\/visitas$/);
    if (visitas && metodo === 'GET') return json(200, estado.visitas[visitas[1]] ?? []);
    const mapa = ruta.match(/^\/mapa-murino\/planos\/([^/]+)\/visitas\/([^/]+)$/);
    if (mapa && metodo === 'GET') {
      const encontrado = estado.mapas[mapa[2]];
      return encontrado ? json(200, encontrado) : json(404, { message: 'La visita no tiene registro en este plano' });
    }
    if (mapa && metodo === 'PUT') {
      const encontrado = estado.mapas[mapa[2]];
      return encontrado ? json(200, encontrado) : json(404, { message: 'Visita no encontrada' });
    }
    return json(404, { message: 'No se encontró el registro solicitado.' });
  });
  return estado;
}

export function llamadasApi(fetchMock: Mock, metodo: string, sufijo: string) {
  return fetchMock.mock.calls.filter(([url, init]) => (init?.method ?? 'GET') === metodo && new URL(String(url)).pathname.endsWith(sufijo));
}
