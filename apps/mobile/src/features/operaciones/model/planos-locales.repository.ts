import type { SqliteDatabasePort } from '../../../shared/db/sqlite/database-port';
import { obtenerBaseDeDatos } from '../../../shared/db/sqlite';

/**
 * Estados de un plano creado en el teléfono:
 * - PENDIENTE_CREAR: el plano aún no existe en el servidor.
 * - PENDIENTE_IMAGEN: el plano existe en el servidor; falta subir y confirmar su imagen.
 * - LISTO: plano e imagen confirmados. La imagen local se conserva.
 * - ERROR_DEFINITIVO: el servidor rechazó el plano (403, 404, 409 o 400): no se reintenta solo. Las inspecciones que
 *   lo usan esperan (el servidor las rechazaría) hasta que el técnico lo renombre y reintente (`reintentarConNombre`).
 */
export type EstadoPlanoLocal = 'PENDIENTE_CREAR' | 'PENDIENTE_IMAGEN' | 'LISTO' | 'ERROR_DEFINITIVO';

export interface PlanoLocal {
  id: string;
  proyectoId: string;
  nombre: string;
  /** Ruta relativa de la imagen guardada en el teléfono (documentos de la app). */
  imagenRuta: string;
  ancho: number;
  alto: number;
  estado: EstadoPlanoLocal;
  /** Clave devuelta por el servidor tras subir los bytes; permite reanudar solo la confirmación. */
  claveSubida: string | null;
  intentos: number;
  ultimoError: string | null;
  creadoEn: string;
}

interface FilaPlanoLocal {
  id: string;
  proyecto_id: string;
  nombre: string;
  imagen_ruta: string;
  ancho: number;
  alto: number;
  estado: string;
  clave_subida: string | null;
  intentos: number;
  ultimo_error: string | null;
  creado_en: string;
}

function aPlanoLocal(f: FilaPlanoLocal): PlanoLocal {
  return {
    id: f.id,
    proyectoId: f.proyecto_id,
    nombre: f.nombre,
    imagenRuta: f.imagen_ruta,
    ancho: f.ancho,
    alto: f.alto,
    estado: f.estado as EstadoPlanoLocal,
    claveSubida: f.clave_subida,
    intentos: f.intentos,
    ultimoError: f.ultimo_error,
    creadoEn: f.creado_en,
  };
}

const COLUMNAS =
  'id, proyecto_id, nombre, imagen_ruta, ancho, alto, estado, clave_subida, intentos, ultimo_error, creado_en';

/** Cola local de planos creados sin señal: se crean y suben al servidor cuando hay conexión. */
export class PlanosLocalesRepository {
  constructor(
    readonly usuarioId: string,
    private readonly db: SqliteDatabasePort = obtenerBaseDeDatos(),
  ) {}

  async crear(datos: {
    id: string;
    proyectoId: string;
    nombre: string;
    imagenRuta: string;
    ancho: number;
    alto: number;
  }): Promise<PlanoLocal> {
    if (!this.usuarioId) throw new Error('Inicie sesión para crear un plano.');
    const ahora = new Date().toISOString();
    await this.db.runAsync(
      `INSERT INTO planos_locales (id, usuario_id, proyecto_id, nombre, imagen_ruta, ancho, alto, estado, intentos, creado_en, actualizado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDIENTE_CREAR', 0, ?, ?);`,
      [datos.id, this.usuarioId, datos.proyectoId, datos.nombre, datos.imagenRuta, datos.ancho, datos.alto, ahora, ahora],
    );
    return {
      ...datos,
      estado: 'PENDIENTE_CREAR',
      claveSubida: null,
      intentos: 0,
      ultimoError: null,
      creadoEn: ahora,
    };
  }

  async obtener(id: string): Promise<PlanoLocal | null> {
    const fila = await this.db.getFirstAsync<FilaPlanoLocal>(`SELECT ${COLUMNAS} FROM planos_locales WHERE id = ? AND usuario_id = ?;`, [id, this.usuarioId]);
    return fila ? aPlanoLocal(fila) : null;
  }

  async listarPorProyecto(proyectoId: string): Promise<PlanoLocal[]> {
    const filas = await this.db.getAllAsync<FilaPlanoLocal>(
      `SELECT ${COLUMNAS} FROM planos_locales WHERE proyecto_id = ? AND usuario_id = ? ORDER BY creado_en ASC;`,
      [proyectoId, this.usuarioId],
    );
    return filas.map(aPlanoLocal);
  }

  /**
   * Planos que todavía no están completos en el servidor, incluidos los rechazados: un servicio con estaciones en
   * ellos no se envía (el servidor rechazaría todo el mapa de la inspección por un plano que no conoce).
   */
  async listarPendientes(): Promise<PlanoLocal[]> {
    const filas = await this.db.getAllAsync<FilaPlanoLocal>(
      `SELECT ${COLUMNAS} FROM planos_locales WHERE usuario_id = ? AND estado <> 'LISTO' ORDER BY creado_en ASC;`,
      [this.usuarioId],
    );
    return filas.map(aPlanoLocal);
  }

  /** Planos que la cola reintenta sola (ni completos ni rechazados), del más antiguo al más reciente. */
  async listarParaReintentar(): Promise<PlanoLocal[]> {
    const filas = await this.db.getAllAsync<FilaPlanoLocal>(
      `SELECT ${COLUMNAS} FROM planos_locales WHERE usuario_id = ? AND estado NOT IN ('LISTO', 'ERROR_DEFINITIVO') ORDER BY creado_en ASC;`,
      [this.usuarioId],
    );
    return filas.map(aPlanoLocal);
  }

  /** Cambia el nombre con que se crea el plano en el servidor (sin tocar su estado). */
  async renombrar(id: string, nombre: string): Promise<void> {
    await this.db.runAsync(`UPDATE planos_locales SET nombre = ?, actualizado_en = ? WHERE id = ? AND usuario_id = ?;`, [nombre, new Date().toISOString(), id, this.usuarioId]);
  }

  /**
   * El técnico corrige un plano rechazado: con el nombre indicado vuelve a la cola desde el inicio (crear es idempotente
   * por id). La foto local se conserva.
   */
  async reintentarConNombre(id: string, nombre: string): Promise<void> {
    const limpio = nombre.trim();
    if (!limpio) throw new Error('Escriba el nombre del plano.');
    if (limpio.length > 100) throw new Error('El nombre del plano no puede superar 100 caracteres.');
    await this.db.runAsync(
      `UPDATE planos_locales SET nombre = ?, estado = 'PENDIENTE_CREAR', clave_subida = NULL, intentos = 0, ultimo_error = NULL, actualizado_en = ? WHERE id = ? AND usuario_id = ?;`,
      [limpio, new Date().toISOString(), id, this.usuarioId],
    );
  }

  /** Cuántos planos siguen reintentándose y cuántos rechazó el servidor (para la barra de estado de envío). */
  async contarPendientesYErrores(): Promise<{ pendientes: number; errores: number }> {
    const filas = await this.db.getAllAsync<{ estado: string; n: number }>(
      `SELECT estado, COUNT(*) AS n FROM planos_locales WHERE usuario_id = ? GROUP BY estado;`,
      [this.usuarioId],
    );
    let pendientes = 0;
    let errores = 0;
    for (const f of filas) {
      if (f.estado === 'ERROR_DEFINITIVO') errores += Number(f.n);
      else if (f.estado !== 'LISTO') pendientes += Number(f.n);
    }
    return { pendientes, errores };
  }

  async marcarCreado(id: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE planos_locales SET estado = 'PENDIENTE_IMAGEN', ultimo_error = NULL, actualizado_en = ? WHERE id = ? AND usuario_id = ?;`,
      [new Date().toISOString(), id, this.usuarioId],
    );
  }

  async guardarClaveSubida(id: string, clave: string): Promise<void> {
    await this.db.runAsync(`UPDATE planos_locales SET clave_subida = ?, actualizado_en = ? WHERE id = ? AND usuario_id = ?;`, [
      clave,
      new Date().toISOString(),
      id,
      this.usuarioId,
    ]);
  }

  async marcarListo(id: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE planos_locales SET estado = 'LISTO', ultimo_error = NULL, actualizado_en = ? WHERE id = ? AND usuario_id = ?;`,
      [new Date().toISOString(), id, this.usuarioId],
    );
  }

  /** El servidor rechazó el plano: deja de reintentarse y conserva el motivo. */
  async marcarErrorDefinitivo(id: string, error: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE planos_locales SET estado = 'ERROR_DEFINITIVO', intentos = intentos + 1, ultimo_error = ?, actualizado_en = ? WHERE id = ? AND usuario_id = ?;`,
      [error, new Date().toISOString(), id, this.usuarioId],
    );
  }

  async registrarFallo(id: string, error: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE planos_locales SET intentos = intentos + 1, ultimo_error = ?, actualizado_en = ? WHERE id = ? AND usuario_id = ?;`,
      [error, new Date().toISOString(), id, this.usuarioId],
    );
  }
}
