import type { MapaVisita, Plano, VisitaDelPlano } from '@gafer/contracts';
import { fetchConTimeout, TIMEOUT_ALMACENAMIENTO_MS } from '../../../shared/api/api-client';
import { generarUuid } from '../../../shared/utils/uuid';
import type { FilesystemPort } from '../../../shared/storage/filesystem';
import type { ImagenPlanoCapturada } from './captura-plano';
import { construirEstacionesServidor, type EstacionServidor } from './mapa-estaciones';
import type { MapaVisitaCacheRepository } from './mapa-visita-cache.repository';
import type { PlanoLocal, PlanosLocalesRepository } from './planos-locales.repository';

/** Lo que el servicio del mapa necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClienteMapa {
  listarVisitasPlano(planoId: string, token?: string): Promise<VisitaDelPlano[]>;
  obtenerMapaVisita(planoId: string, visitaId: string, token?: string): Promise<MapaVisita>;
}

/** Plano que el técnico puede elegir: del servidor, creado en el teléfono, o ambos. */
export interface PlanoMapa {
  id: string;
  nombre: string;
  servidor?: Plano;
  local?: PlanoLocal;
  /** true si aún no está completo en el servidor ("Plano pendiente de subir"). */
  pendiente: boolean;
}

/** Une los planos del servidor con los creados en el teléfono (sin duplicar por id). El servidor manda en el nombre. */
export function fusionarPlanos(servidor: readonly Plano[], locales: readonly PlanoLocal[]): PlanoMapa[] {
  const resultado = new Map<string, PlanoMapa>();
  for (const s of servidor) resultado.set(s.id, { id: s.id, nombre: s.nombre, servidor: s, pendiente: false });
  for (const l of locales) {
    const existente = resultado.get(l.id);
    resultado.set(l.id, {
      id: l.id,
      nombre: existente?.nombre ?? l.nombre,
      servidor: existente?.servidor,
      local: l,
      // Un plano local ya listo no está pendiente; si el servidor lo trae con imagen, tampoco.
      pendiente: l.estado !== 'LISTO' && l.estado !== 'ERROR_DEFINITIVO' && !existente?.servidor?.imagen,
    });
  }
  return [...resultado.values()];
}

export function rutaImagenPlanoLocal(planoId: string): string {
  return `planos/locales/${planoId}.jpg`;
}

export function rutaImagenPlanoCache(planoId: string, version: number, contentType: string): string {
  return `planos/cache/${planoId}_v${version}.${contentType === 'image/png' ? 'png' : 'jpg'}`;
}

/**
 * Crea un plano en el teléfono (funciona sin señal): guarda la foto en documentos de la app y lo deja en la cola
 * para crearse y subirse al servidor. El id se genera aquí; reenviarlo no duplica el plano.
 */
export async function crearPlanoLocal(
  deps: { repo: Pick<PlanosLocalesRepository, 'crear'>; fs: FilesystemPort },
  datos: { proyectoId: string; nombre: string; imagen: ImagenPlanoCapturada; id?: string },
): Promise<PlanoLocal> {
  const nombre = datos.nombre.trim();
  if (!nombre) throw new Error('Escriba el nombre del plano.');
  if (nombre.length > 100) throw new Error('El nombre del plano no puede superar 100 caracteres.');
  const id = datos.id ?? generarUuid();
  const ruta = rutaImagenPlanoLocal(id);
  await deps.fs.escribir(ruta, datos.imagen.bytes);
  return deps.repo.crear({
    id,
    proyectoId: datos.proyectoId,
    nombre,
    imagenRuta: ruta,
    ancho: datos.imagen.ancho,
    alto: datos.imagen.alto,
  });
}

export interface DatosPlanoMapa {
  /** URI local de la imagen (documentos de la app) lista para dibujar; null si aún no hay copia local. */
  imagenUri: string | null;
  estaciones: EstacionServidor[];
  /** true si el último mapa salió de la copia guardada (sin conexión). */
  desactualizado: boolean;
}

/**
 * Datos para dibujar un plano: la imagen (copia local, o descarga de la URL prefirmada que se guarda por plano y
 * versión) y las estaciones con sus colores según la ÚLTIMA visita (con copia local para trabajar sin señal).
 */
export async function cargarDatosPlano(
  plano: PlanoMapa,
  deps: {
    api: ClienteMapa;
    token?: string;
    cache: MapaVisitaCacheRepository;
    fs: FilesystemPort;
    fetchFn?: typeof fetch;
  },
): Promise<DatosPlanoMapa> {
  const imagenUri = await resolverImagen(plano, deps);

  // Plano que aún no existe en el servidor: no hay visitas ni colores que pedir.
  if (plano.local && plano.local.estado === 'PENDIENTE_CREAR' && !plano.servidor) {
    return { imagenUri, estaciones: [], desactualizado: false };
  }

  let mapa: MapaVisita | null = null;
  let desactualizado = false;
  try {
    const visitas = await deps.api.listarVisitasPlano(plano.id, deps.token);
    const ultima = visitas[visitas.length - 1];
    if (ultima) {
      mapa = await deps.api.obtenerMapaVisita(plano.id, ultima.visitaId, deps.token);
      await deps.cache.guardar(plano.id, mapa).catch(() => undefined);
    }
  } catch {
    mapa = await deps.cache.obtener(plano.id).catch(() => null);
    desactualizado = mapa !== null;
  }
  return { imagenUri, estaciones: construirEstacionesServidor(mapa, plano.servidor?.imagen), desactualizado };
}

/** Un plano creado en el teléfono sube su foto como la primera versión de la imagen del plano. */
const VERSION_IMAGEN_SUBIDA_DESDE_TELEFONO = 1;

async function resolverImagen(
  plano: PlanoMapa,
  deps: { fs: FilesystemPort; fetchFn?: typeof fetch },
): Promise<string | null> {
  const imagen = plano.servidor?.imagen;
  // La foto del teléfono es la versión que el teléfono subió (la primera). Si la web subió una más nueva, las
  // ubicaciones del servidor son de esa otra imagen: se descarga la vigente en lugar de dibujar sobre la vieja.
  const fotoLocalVigente = !imagen || imagen.version === VERSION_IMAGEN_SUBIDA_DESDE_TELEFONO;
  if (plano.local && fotoLocalVigente && (await deps.fs.existe(plano.local.imagenRuta))) {
    return deps.fs.obtenerUri?.(plano.local.imagenRuta) ?? null;
  }
  if (!imagen) return null;
  const ruta = rutaImagenPlanoCache(plano.id, imagen.version, imagen.contentType);
  if (await deps.fs.existe(ruta)) return deps.fs.obtenerUri?.(ruta) ?? null;
  try {
    const bytes = await fetchConTimeout(
      deps.fetchFn ?? fetch, imagen.url, {}, TIMEOUT_ALMACENAMIENTO_MS,
      async respuesta => respuesta.ok ? new Uint8Array(await respuesta.arrayBuffer()) : null,
    );
    if (!bytes) return null;
    await deps.fs.escribir(ruta, bytes);
    return deps.fs.obtenerUri?.(ruta) ?? null;
  } catch {
    return null;
  }
}
