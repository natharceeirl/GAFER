import type { MapaVisita, Plano, RegistrarVisitaMapa, VisitaDelPlano } from '@gafer/contracts';
import { apiFetch } from '../../../shared/api/http-client';
import {
  creacionDePlano,
  mapaDeApi,
  planoDeApi,
  visitasDeApi,
  type DatosPlano,
  type MapaVisitaVista,
  type PlanoVista,
  type VisitaPlanoVista,
} from '../model/mapa-mapper';

const RUTA = '/mapa-murino';

export async function listarPlanos(proyectoId: string): Promise<PlanoVista[]> {
  return (await apiFetch<Plano[]>(`${RUTA}/proyectos/${proyectoId}/planos`)).map(planoDeApi);
}

export async function crearPlano(proyectoId: string, datos: DatosPlano): Promise<PlanoVista> {
  return planoDeApi(await apiFetch<Plano>(`${RUTA}/proyectos/${proyectoId}/planos`, { metodo: 'POST', cuerpo: creacionDePlano(datos) }));
}

export async function listarVisitasPlano(planoId: string): Promise<VisitaPlanoVista[]> {
  return visitasDeApi(await apiFetch<VisitaDelPlano[]>(`${RUTA}/planos/${planoId}/visitas`));
}

export async function obtenerMapaVisita(planoId: string, visitaId: string): Promise<MapaVisitaVista> {
  return mapaDeApi(await apiFetch<MapaVisita>(`${RUTA}/planos/${planoId}/visitas/${visitaId}`));
}

/** Reemplaza lo registrado del plano en esa visita y devuelve el mapa resultante. */
export async function registrarVisitaMapa(planoId: string, visitaId: string, registro: RegistrarVisitaMapa): Promise<MapaVisitaVista> {
  return mapaDeApi(await apiFetch<MapaVisita>(`${RUTA}/planos/${planoId}/visitas/${visitaId}`, { metodo: 'PUT', cuerpo: registro }));
}
