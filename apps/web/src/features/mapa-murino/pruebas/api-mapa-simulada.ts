import type { Mock } from 'vitest';
import type { EstacionEnMapa, ImagenDelPlano, MapaVisita, Plano, VisitaDelPlano } from '@gafer/contracts';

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

export function imagenApi(parcial: Partial<ImagenDelPlano> = {}): ImagenDelPlano {
  return {
    version: 1,
    url: 'https://almacen.test/planos/fondo.png',
    contentType: 'image/png',
    vigenteDesde: '2026-10-01',
    ubicaciones: [],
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
  /** Respuesta forzada del PUT al almacenamiento (p. ej. un 403 de URL vencida). */
  subirArchivo?: Response;
  /** Respuesta forzada al confirmar la imagen (p. ej. un 400 del servidor). */
  confirmar?: Response;
}

/** Simula `/api/mapa-murino` sobre un `fetch` simulado; crear un plano lo agrega a la lista. */
export function simularApiMapa(fetchMock: Mock, inicial: Inicial = {}) {
  const estado = { planos: inicial.planos ?? [planoApi()], visitas: inicial.visitas ?? {}, mapas: inicial.mapas ?? {} };
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const direccion = new URL(String(url));
    const ruta = direccion.pathname.replace(/^\/api/, '');
    const metodo = init?.method ?? 'GET';
    // PUT directo del navegador al almacenamiento, con la URL prefirmada (GAF-101).
    if (direccion.host === 'almacen.test') return inicial.subirArchivo ?? new Response(null, { status: 200 });
    const subida = ruta.match(/^\/mapa-murino\/planos\/([^/]+)\/imagen\/subida$/);
    if (subida && metodo === 'POST') {
      const { contentType } = JSON.parse(String(init?.body));
      const key = `planos/${subida[1]}/f1111111-1111-4111-8111-111111111111.${contentType === 'image/png' ? 'png' : 'jpg'}`;
      return json(201, { key, uploadUrl: `https://almacen.test/subida/${key}`, expiresInSeconds: 900 });
    }
    const confirmar = ruta.match(/^\/mapa-murino\/planos\/([^/]+)\/imagen$/);
    if (confirmar && metodo === 'PUT') {
      if (inicial.confirmar) return inicial.confirmar;
      const plano = estado.planos.find((p) => p.id === confirmar[1]);
      const imagen = imagenApi({ version: (plano?.imagen?.version ?? 0) + 1, url: `https://almacen.test/${JSON.parse(String(init?.body)).key}` });
      estado.planos = estado.planos.map((p) => (p.id === confirmar[1] ? { ...p, imagen } : p));
      return json(200, imagen);
    }
    const ubicacion = ruta.match(/^\/mapa-murino\/planos\/([^/]+)\/estaciones\/([^/]+)\/ubicacion$/);
    if (ubicacion && metodo === 'PUT') {
      const plano = estado.planos.find((p) => p.id === ubicacion[1]);
      if (!plano?.imagen) return json(409, { message: 'El plano no tiene imagen: súbala antes de ubicar estaciones' });
      const { posicion } = JSON.parse(String(init?.body));
      const imagen = {
        ...plano.imagen,
        ubicaciones: [...plano.imagen.ubicaciones.filter((u) => u.estacionId !== ubicacion[2]), { estacionId: ubicacion[2], posicion }],
      };
      estado.planos = estado.planos.map((p) => (p.id === ubicacion[1] ? { ...p, imagen } : p));
      return json(200, imagen);
    }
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
