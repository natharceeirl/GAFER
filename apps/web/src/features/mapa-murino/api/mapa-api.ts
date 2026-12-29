import type {
  ConfirmarImagenPlano,
  ImagenDelPlano,
  MapaVisita,
  Plano,
  RegistrarVisitaMapa,
  SedeInicialMapa,
  SolicitarSubidaImagenPlano,
  SubidaImagenPlano,
  UbicarEstacionEnImagen,
  VisitaDelPlano,
} from '@gafer/contracts';
import { ErrorApi, errorDeRed } from '../../../shared/api/errores';
import { apiFetch } from '../../../shared/api/http-client';
import type { Punto } from '../model/aura';
import { errorDeImagenPlano, tipoDeImagen } from '../model/imagen-plano';
import {
  creacionDePlano,
  imagenDeApi,
  type ImagenPlanoVista,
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

/** Primera sede con un plano que tiene estaciones, para abrir el mapa con algo que mostrar. */
export async function obtenerSedeInicial(): Promise<SedeInicialMapa['sede']> {
  return (await apiFetch<SedeInicialMapa>(`${RUTA}/sede-inicial`)).sede;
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

const MENSAJE_SUBIDA = 'No se pudo subir la imagen. Intente de nuevo.';

/**
 * Sube la imagen de fondo del plano (GAF-101), como las fichas técnicas de los insumos: el API entrega una URL
 * prefirmada con una clave nueva, el navegador envía el archivo con un PUT directo (sin la sesión del API) y al final
 * confirma la clave. El servidor vuelve a validar formato y tamaño con el archivo real.
 */
export async function subirImagenPlano(planoId: string, archivo: File): Promise<ImagenPlanoVista> {
  const motivo = errorDeImagenPlano(archivo);
  if (motivo) throw new ErrorApi({ tipo: 'validacion', status: 400, mensaje: motivo });
  const contentType = tipoDeImagen(archivo);
  const solicitud: SolicitarSubidaImagenPlano = { contentType, tamanoBytes: archivo.size };
  const { key, uploadUrl } = await apiFetch<SubidaImagenPlano>(`${RUTA}/planos/${planoId}/imagen/subida`, { metodo: 'POST', cuerpo: solicitud });

  let respuesta: Response;
  try {
    respuesta = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: archivo });
  } catch {
    throw errorDeRed();
  }
  if (!respuesta.ok) throw new ErrorApi({ tipo: 'servidor', status: respuesta.status, mensaje: MENSAJE_SUBIDA });

  const confirmacion: ConfirmarImagenPlano = { key };
  return imagenDeApi(await apiFetch<ImagenDelPlano>(`${RUTA}/planos/${planoId}/imagen`, { metodo: 'PUT', cuerpo: confirmacion }))!;
}

/** Ubica o mueve una estación sobre la imagen vigente del plano, con posición relativa (0 a 1). */
export async function ubicarEstacionEnImagen(planoId: string, estacionId: string, posicion: Punto): Promise<ImagenPlanoVista> {
  const cuerpo: UbicarEstacionEnImagen = { posicion };
  return imagenDeApi(
    await apiFetch<ImagenDelPlano>(`${RUTA}/planos/${planoId}/estaciones/${estacionId}/ubicacion`, { metodo: 'PUT', cuerpo }),
  )!;
}

/** Reemplaza lo registrado del plano en esa visita y devuelve el mapa resultante. */
export async function registrarVisitaMapa(planoId: string, visitaId: string, registro: RegistrarVisitaMapa): Promise<MapaVisitaVista> {
  return mapaDeApi(await apiFetch<MapaVisita>(`${RUTA}/planos/${planoId}/visitas/${visitaId}`, { metodo: 'PUT', cuerpo: registro }));
}
