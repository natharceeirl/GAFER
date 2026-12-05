import type { CrearPlano, Plano, SolicitarSubidaImagenPlano, SubidaImagenPlano } from '@gafer/contracts';
import { ApiError, ErrorDeConexion, SesionVencidaError } from '../../../shared/api/api-client';
import type { FilesystemPort } from '../../../shared/storage/filesystem';
import type { PlanoLocal, PlanosLocalesRepository } from './planos-locales.repository';

/** Lo que la cola de planos necesita del cliente HTTP (MobileApiClient lo cumple). */
export interface ClientePlanos {
  crearPlano(proyectoId: string, datos: CrearPlano, token?: string): Promise<Plano>;
  solicitarSubidaImagenPlano(planoId: string, datos: SolicitarSubidaImagenPlano, token?: string): Promise<SubidaImagenPlano>;
  subirAUrlPrefirmada(uploadUrl: string, bytes: Uint8Array, contentType: string): Promise<void>;
  confirmarImagenPlano(planoId: string, key: string, token?: string): Promise<void>;
}

export interface ResultadoSyncPlanos {
  /** Planos que quedaron completos (creados e imagen confirmada) en esta pasada. */
  listos: string[];
  /** Planos que fallaron en esta pasada; quedan en la cola para reintentar, salvo los rechazados por el servidor (ERROR_DEFINITIVO). */
  fallidos: { planoId: string; error: string }[];
  /** Sin conexión: la pasada se cortó. */
  sinConexion: boolean;
}

export const CONTENT_TYPE_IMAGEN_PLANO = 'image/jpeg';

/** Respuestas del servidor que repetir no arregla (permiso, plano inexistente, conflicto, datos inválidos). */
const ESTADOS_NO_REINTENTABLES = [400, 403, 404, 409];

function esRechazoDefinitivo(error: unknown): boolean {
  return error instanceof ApiError && !(error instanceof SesionVencidaError) && ESTADOS_NO_REINTENTABLES.includes(error.statusCode);
}

/**
 * Procesa la cola de planos creados en el teléfono, del más antiguo al más reciente:
 * crear (id generado en la app, idempotente) -> pedir subida -> PUT de los bytes -> confirmar.
 * Cada paso persiste su avance: un reintento solo repite lo que falta (si los bytes ya subieron, solo se confirma).
 * La imagen local NUNCA se borra. Con la sesión vencida se corta la pasada (se lanza SesionVencidaError).
 */
export async function sincronizarPlanosLocales(deps: {
  repo: PlanosLocalesRepository;
  fs: FilesystemPort;
  api: ClientePlanos;
  token?: string;
}): Promise<ResultadoSyncPlanos> {
  const resultado: ResultadoSyncPlanos = { listos: [], fallidos: [], sinConexion: false };
  const pendientes = await deps.repo.listarParaReintentar();

  for (const plano of pendientes) {
    try {
      await procesarPlano(plano, deps);
      resultado.listos.push(plano.id);
    } catch (error) {
      if (error instanceof SesionVencidaError) throw error;
      const mensaje = error instanceof Error ? error.message : String(error);
      if (esRechazoDefinitivo(error)) {
        await deps.repo.marcarErrorDefinitivo(plano.id, mensaje);
        resultado.fallidos.push({ planoId: plano.id, error: mensaje });
        continue;
      }
      await deps.repo.registrarFallo(plano.id, mensaje);
      resultado.fallidos.push({ planoId: plano.id, error: mensaje });
      if (error instanceof ErrorDeConexion) {
        resultado.sinConexion = true;
        break;
      }
    }
  }
  return resultado;
}

async function procesarPlano(
  plano: PlanoLocal,
  deps: { repo: PlanosLocalesRepository; fs: FilesystemPort; api: ClientePlanos; token?: string },
): Promise<void> {
  if (plano.estado === 'PENDIENTE_CREAR') {
    await crearEnServidor(plano, deps);
    await deps.repo.marcarCreado(plano.id);
  }

  let clave = plano.claveSubida;
  if (!clave) {
    const bytes = await deps.fs.leerBytes(plano.imagenRuta);
    const subida = await deps.api.solicitarSubidaImagenPlano(
      plano.id,
      { contentType: CONTENT_TYPE_IMAGEN_PLANO, tamanoBytes: bytes.byteLength },
      deps.token,
    );
    try {
      await deps.api.subirAUrlPrefirmada(subida.uploadUrl, bytes, CONTENT_TYPE_IMAGEN_PLANO);
    } catch (error) {
      // El almacenamiento (URL prefirmada vencida, por ejemplo) no es una respuesta de la API: se reintenta con otra URL.
      if (error instanceof ApiError) throw new Error(error.message);
      throw error;
    }
    await deps.repo.guardarClaveSubida(plano.id, subida.key);
    clave = subida.key;
  }

  await deps.api.confirmarImagenPlano(plano.id, clave, deps.token);
  await deps.repo.marcarListo(plano.id);
}

/** Intentos de nombre con sufijo ("Almacén (2)", "Almacén (3)", ...) ante un nombre ya usado en el proyecto. */
const MAX_SUFIJOS_NOMBRE = 9;

const esNombreRepetido = (error: unknown) =>
  error instanceof ApiError && error.statusCode === 409 && /nombre en el proyecto/i.test(error.message);
const esMismoPlanoConOtroNombre = (error: unknown) =>
  error instanceof ApiError && error.statusCode === 409 && /mismo identificador|ese identificador y otro nombre/i.test(error.message);

/**
 * Crea el plano en el servidor. Un 409 por nombre repetido reintenta con un sufijo (y lo guarda); un 409 porque el
 * mismo plano (mismo id, mismo proyecto) ya existe con otro nombre lo adopta: ya está creado.
 */
async function crearEnServidor(
  plano: PlanoLocal,
  deps: { repo: PlanosLocalesRepository; api: ClientePlanos; token?: string },
): Promise<void> {
  const base = plano.nombre;
  for (let intento = 1; intento <= MAX_SUFIJOS_NOMBRE; intento++) {
    const nombre = intento === 1 ? base : `${base.slice(0, 100 - ` (${intento})`.length)} (${intento})`;
    try {
      await deps.api.crearPlano(plano.proyectoId, { id: plano.id, nombre, puntos: [], cerrado: true }, deps.token);
      if (nombre !== plano.nombre) await deps.repo.renombrar(plano.id, nombre);
      return;
    } catch (error) {
      if (esMismoPlanoConOtroNombre(error)) return;
      if (!esNombreRepetido(error) || intento === MAX_SUFIJOS_NOMBRE) throw error;
    }
  }
}
