import type { CrearPlano, Estacion, MapaVisita, Plano, ResumenMapa, VisitaDelPlano } from '@gafer/contracts';
import type { InspeccionRegistrada, Punto } from './aura';

/**
 * Traducción entre el API del mapa murino (`/mapa-murino`) y el modelo de vista.
 * El servidor ya reconstruye el mapa de cada visita (aura, posición, resumen): la vista solo lo ordena y
 * separa lo que el lienzo dibuja aparte (flechas de reubicación y anillos de las recién instaladas).
 */

export interface PlanoVista {
  id: string;
  nombre: string;
  puntos: Punto[];
  cerrado: boolean;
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
}

export interface DatosPlano {
  nombre: string;
  puntos: Punto[];
  cerrado: boolean;
}

export function planoDeApi(api: Plano): PlanoVista {
  return { id: api.id, nombre: api.nombre, puntos: api.puntos, cerrado: api.cerrado };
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
