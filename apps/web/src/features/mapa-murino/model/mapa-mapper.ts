import type { CrearPlano, Estacion, ImagenDelPlano, MapaVisita, Plano, ResumenMapa, VisitaDelPlano } from '@gafer/contracts';
import type { InspeccionRegistrada, Punto } from './aura';

/**
 * Traducción entre el API del mapa murino (`/mapa-murino`) y el modelo de vista.
 * El servidor ya reconstruye el mapa de cada visita (aura, posición, resumen): la vista solo lo ordena y
 * separa lo que el lienzo dibuja aparte (flechas de reubicación y anillos de las recién instaladas).
 */

/** Imagen de fondo de un plano (GAF-101). Las ubicaciones son relativas a la imagen (0 a 1), por id de estación. */
export interface ImagenPlanoVista {
  version: number;
  url: string;
  vigenteDesde: string;
  ubicaciones: Record<string, Punto>;
  /** Estaciones sin ubicar en esta versión cuya ubicación se tomó de otra versión de la imagen. */
  heredadas: string[];
}

export interface PlanoVista {
  id: string;
  nombre: string;
  puntos: Punto[];
  cerrado: boolean;
  /** Imagen vigente; `null` si el plano se dibuja sobre la cuadrícula. */
  imagen: ImagenPlanoVista | null;
}

export interface VisitaPlanoVista {
  id: string;
  fecha: string;
  estaciones: number;
}

export interface EstacionMapaVista {
  estacion: Estacion;
  posicion: Punto;
  historial: InspeccionRegistrada[];
  reubicadaDesde: Punto | null;
  instaladaEnVisita: boolean;
  reubicaciones: string[];
}

export interface MapaVisitaVista {
  fecha: string;
  estaciones: EstacionMapaVista[];
  resumen: ResumenMapa;
  reubicaciones: Array<{ id: string; desde: Punto }>;
  nuevas: string[];
  /** Imagen con que se ve el plano en esta visita (la vigente ese día); `null` en un plano de cuadrícula. */
  imagen: ImagenPlanoVista | null;
}

export interface DatosPlano {
  nombre: string;
  puntos: Punto[];
  cerrado: boolean;
}

export function planoDeApi(api: Plano): PlanoVista {
  return { id: api.id, nombre: api.nombre, puntos: api.puntos, cerrado: api.cerrado, imagen: imagenDeApi(api.imagen) };
}

/** Imagen de fondo con las estaciones ubicadas por id; `null` si el plano se dibuja sobre la cuadrícula. */
export function imagenDeApi(api: ImagenDelPlano | null | undefined): ImagenPlanoVista | null {
  if (!api) return null;
  return {
    version: api.version,
    url: api.url,
    vigenteDesde: api.vigenteDesde,
    ubicaciones: Object.fromEntries(api.ubicaciones.map((u) => [u.estacionId, u.posicion])),
    heredadas: api.ubicaciones.filter((u) => u.posicionHeredada).map((u) => u.estacionId),
  };
}

export function visitasDeApi(api: VisitaDelPlano[]): VisitaPlanoVista[] {
  return [...api].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((v) => ({ id: v.visitaId, fecha: v.fecha, estaciones: v.estaciones }));
}

export function mapaDeApi(api: MapaVisita): MapaVisitaVista {
  const estaciones = [...api.estaciones]
    .sort((a, b) => a.estacion.numero - b.estacion.numero)
    .map((e) => ({
      estacion: e.estacion,
      posicion: e.posicion,
      historial: e.historial,
      reubicadaDesde: e.reubicadaDesde,
      instaladaEnVisita: e.instaladaEnVisita,
      reubicaciones: e.reubicaciones,
    }));
  return {
    fecha: api.fecha,
    estaciones,
    resumen: api.resumen,
    reubicaciones: estaciones.flatMap((e) => (e.reubicadaDesde ? [{ id: e.estacion.id, desde: e.reubicadaDesde }] : [])),
    nuevas: estaciones.filter((e) => e.instaladaEnVisita).map((e) => e.estacion.id),
    imagen: imagenDeApi(api.imagen),
  };
}

/** Cuerpo de `POST /mapa-murino/proyectos/:proyectoId/planos`. */
export function creacionDePlano(datos: DatosPlano): CrearPlano {
  return { nombre: datos.nombre.trim(), puntos: datos.puntos, cerrado: datos.cerrado };
}

/** Crear planos es tarea de gestión: el servidor solo lo admite a Administrador y Supervisor. */
export function puedeCrearPlanos(rol: string): boolean {
  return rol === 'ADMINISTRADOR' || rol === 'SUPERVISOR';
}
