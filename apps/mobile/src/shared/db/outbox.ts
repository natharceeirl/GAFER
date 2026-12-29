/**
 * GAFER Mobile — OutboxQueue (Offline-First)
 * Cola de operaciones durable respaldada por la tabla sync_outbox en SQLite (Guía Rev 2 §6.1).
 * Soporta también OutboxStorage para retrocompatibilidad con suites de pruebas unitarias.
 */

import {
  OperacionSync,
  LoteSyncRequest,
  LoteSyncResponse,
  LoteSyncResponseSchema,
} from '@gafer/contracts';
import { SqliteDatabasePort, obtenerBaseDeDatos } from './sqlite';
import { fetchConTimeout, SesionVencidaError, TIMEOUT_SYNC_MS } from '../api/api-client';
import { log } from '../log';
import { traducirRechazo } from '../api/mensajes-rechazo';

export interface OutboxStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryOutboxStorage implements OutboxStorage {
  private store = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }
  async removeItem(key: string): Promise<void> {
    this.store.delete(key);
  }
}

export interface OpcionesEncolarOutbox {
  deviceId?: string;
  aggregateType?: string;
  aggregateSeq?: number;
  priority?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  baseVersion?: number;
}

export interface OutboxRecord {
  operacion: OperacionSync;
  intentos: number;
  sincronizado: boolean;
  rechazado?: boolean;
  ultimoError?: string;
  proximoReintento?: string | null;
  aggregateSeq?: number;
  priority?: string;
}

interface FilaSyncOutboxDb {
  operation_id: string;
  device_id: string;
  user_id: string;
  aggregate_type: string;
  aggregate_id: string;
  operation_type: string;
  base_version: number;
  payload_kind: string;
  changed_fields_json: string | null;
  payload_json: string;
  aggregate_seq: number;
  priority: string;
  depends_on_operation_id: string | null;
  created_at_local: string;
  attempt_count: number;
  last_attempt_at: string | null;
  next_retry_at: string | null;
  status: string;
  last_error_code: string | null;
  last_error_message_sanitized: string | null;
}

export interface RechazoOutbox {
  servicioId: string;
  motivo: string | null;
}

/** Fallo al leer o escribir el almacenamiento local, distinto de un error de red o del servidor. */
export class ErrorPersistenciaLocal extends Error {
  constructor(mensaje: string, causa?: unknown) {
    super(mensaje, { cause: causa });
    this.name = 'ErrorPersistenciaLocal';
  }
}

/** Rechazos de validación: reenviar lo mismo da el mismo rechazo, pero solo por la operación inválida del lote. */
function esRechazoDeValidacion(status: number): boolean {
  return [400, 404, 410, 422].includes(status);
}

/**
 * Tope de cada pedido de sincronización. El servidor acepta hasta 5 MB por cuerpo; se deja margen para que una firma
 * (data URL) o varias fotos referenciadas no hagan rechazar el lote entero con 413.
 */
export const LIMITE_BYTES_LOTE = 3.5 * 1024 * 1024;

/** Código con que se apartan las operaciones que el servidor no deja enviar al técnico (403). */
export const CODIGO_SIN_PERMISO = 'SIN_PERMISO';
/** Código de una operación que el servidor rechazó por sus datos (400/404/410/422). */
export const CODIGO_RECHAZO_VALIDACION = 'RECHAZO_VALIDACION';
/** Código de una operación que sola ya supera lo que el servidor acepta por pedido (413). */
export const CODIGO_DEMASIADO_GRANDE = 'DEMASIADO_GRANDE';
/**
 * Código de una operación retenida porque una anterior sobre lo mismo (la misma estación, o el mismo tipo de registro
 * del servicio) quedó FAILED: enviarla antes haría que, al reintentar, la anterior pise a la más nueva en el servidor.
 */
export const CODIGO_DEPENDE_DE_FALLIDA = 'DEPENDE_DE_FALLIDA';

const TIPOS_ESTACION = new Set(['REGISTRO_ESTACION', 'ACTUALIZACION_ESTACION']);
const ESPERAS_REINTENTO_MS = [5_000, 15_000, 45_000, 120_000, 300_000];

/**
 * Claves de lo que una operación modifica dentro del servicio, para no reordenar dos operaciones sobre lo mismo:
 * una estación (por id y por número), un archivo (por fileId) o, en los demás registros, el tipo de registro.
 */
function clavesDeDependencia(tipo: string, payload: Record<string, unknown>): string[] {
  if (TIPOS_ESTACION.has(tipo)) {
    const claves: string[] = [];
    if (typeof payload.estacionId === 'string') claves.push(`estacion-id:${payload.estacionId}`);
    if (payload.numeroEstacion !== undefined) claves.push(`estacion-num:${String(payload.numeroEstacion)}`);
    return claves.length > 0 ? claves : ['estacion'];
  }
  if (tipo === 'REGISTRO_ARCHIVO' && typeof payload.fileId === 'string') return [`archivo:${payload.fileId}`];
  return [`tipo:${tipo}`];
}

function dependeDe(record: OutboxRecord, bloqueadas: Set<string>): boolean {
  return clavesDeDependencia(record.operacion.tipo, record.operacion.payload).some((c) => bloqueadas.has(c));
}

/**
 * El servidor no deja a este técnico enviar los datos del servicio (403). Las operaciones quedan guardadas como FAILED
 * (SIN_PERMISO): no se reintentan solas, se reenvían con `reintentarFallidas` cuando el supervisor lo resuelva.
 */
export class PermisoDenegadoError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'PermisoDenegadoError';
  }
}

export interface OpcionesEnvioLote {
  /** Id con que se registraron las operaciones en el teléfono (el del servicio), si difiere del de la inspección. */
  agregadoLocalId?: string;
  /** Token de sesión del técnico. */
  token?: string;
  /** Tope de bytes por pedido (por defecto LIMITE_BYTES_LOTE). */
  limiteBytes?: number;
}

/** Bytes UTF-8 de un texto (sin depender de TextEncoder). */
function bytesUtf8(texto: string): number {
  let bytes = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

/** Resultado de enviar un tramo del lote. */
type ResultadoTramo =
  | { tipo: 'ok'; respuesta: LoteSyncResponse }
  | { tipo: 'rechazo'; status: number; motivo: string }
  | { tipo: 'red'; motivo: string };

export class OutboxQueue {
  private cola: OutboxRecord[] = [];
  private readonly contadoresEnMemoria = new Map<string, number>();
  private readonly storageKey = 'gafer_outbox_queue_v1';
  private db?: SqliteDatabasePort;
  private storage?: OutboxStorage;

  constructor(target?: SqliteDatabasePort | OutboxStorage, private readonly usuarioId?: string) {
    if (target && 'execAsync' in target) {
      this.db = target;
    } else if (target && 'getItem' in target) {
      this.storage = target;
    } else {
      // Sin destino explícito exigimos la base real: degradar a memoria perdería operaciones al cerrar la app.
      // El modo sin SQLite solo existe pasando un OutboxStorage de forma explícita.
      try {
        this.db = obtenerBaseDeDatos();
      } catch (causa) {
        throw new Error(
          'OutboxQueue requiere la base de datos SQLite inicializada. Llama primero a inicializarBaseDeDatos() o pasa un OutboxStorage explícito.',
          { cause: causa },
        );
      }
    }
  }

  private get filtroUsuario(): string {
    return this.usuarioId === undefined ? '' : ' AND user_id = ?';
  }

  private get parametrosUsuario(): string[] {
    return this.usuarioId === undefined ? [] : [this.usuarioId];
  }

  /**
   * Carga las operaciones pendientes desde SQLite (o storage de fallback).
   */
  async inicializar(): Promise<void> {
    if (this.db) {
      const filas = await this.db.getAllAsync<FilaSyncOutboxDb>(
        `SELECT * FROM sync_outbox 
         WHERE status = 'PENDING'${this.filtroUsuario}
         ORDER BY 
           CASE priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'NORMAL' THEN 3 ELSE 4 END ASC,
           aggregate_seq ASC,
           created_at_local ASC;`,
        this.parametrosUsuario,
      );

      const corruptas: string[] = [];
      this.cola = filas.flatMap((fila) => {
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(fila.payload_json);
        } catch {
          // Nunca se envía un payload vacío en su lugar: la operación se aparta para revisión.
          corruptas.push(fila.operation_id);
          return [];
        }

        return [{
          operacion: {
            operationId: fila.operation_id,
            tipo: fila.operation_type as any,
            agregadoId: fila.aggregate_id,
            actorId: fila.user_id,
            clienteTimestamp: fila.created_at_local,
            payload,
          },
          intentos: fila.attempt_count,
          sincronizado: fila.status === 'SYNCED',
          rechazado: fila.status === 'REJECTED',
          ultimoError: fila.last_error_message_sanitized ?? undefined,
          proximoReintento: fila.next_retry_at,
          aggregateSeq: fila.aggregate_seq,
          priority: fila.priority,
        }];
      });
      if (corruptas.length > 0) {
        await this.apartar(corruptas, 'FAILED', 'payload_json corrupto: la operación no se puede reenviar');
      }
      return;
    }

    if (this.storage) {
      const raw = await this.storage.getItem(this.storageKey);
      if (raw) {
        try {
          this.cola = JSON.parse(raw);
        } catch {
          this.cola = [];
        }
      }
    }
  }

  private async persistir(): Promise<void> {
    if (this.storage) {
      await this.storage.setItem(this.storageKey, JSON.stringify(this.cola));
    }
  }

  /**
   * Siguiente número de secuencia del agregado, calculado dentro de la transacción del INSERT.
   *
   * La secuencia se cuenta por `aggregate_id` (sin importar el `aggregate_type`), porque
   * el lote que se envía al servidor agrupa por `agregadoId`: así las operaciones de
   * distinto tipo sobre la misma inspección conservan el orden en que se registraron.
   *
   * Usa el mayor entre el contador persistido en `sync_metadata` y el MAX(aggregate_seq)
   * de la tabla, así que nunca retrocede: ni al limpiar las operaciones sincronizadas
   * ni al reiniciar la app. Un `aggregateSeq` explícito se respeta y adelanta el contador.
   */
  private async reservarSecuencia(
    tx: SqliteDatabasePort,
    aggregateId: string,
    seqExplicita?: number,
  ): Promise<number> {
    const clave = `outbox_seq:${aggregateId}`;
    const contador = await tx.getFirstAsync<{ value: string }>(
      `SELECT value FROM sync_metadata WHERE key = ?;`,
      [clave],
    );
    const maximo = await tx.getFirstAsync<{ max_seq: number | null }>(
      `SELECT MAX(aggregate_seq) AS max_seq FROM sync_outbox WHERE aggregate_id = ?;`,
      [aggregateId],
    );

    const ultima = Math.max(Number(contador?.value ?? 0), Number(maximo?.max_seq ?? 0));
    const seq = seqExplicita ?? ultima + 1;

    await tx.runAsync(
      `INSERT INTO sync_metadata (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
      [clave, String(Math.max(seq, ultima)), new Date().toISOString()],
    );
    return seq;
  }

  /** Versión en memoria de reservarSecuencia para el modo OutboxStorage (sin SQLite). */
  private siguienteSecuenciaEnMemoria(aggregateId: string): number {
    const usadas = this.cola
      .filter((r) => r.operacion.agregadoId === aggregateId)
      .map((r) => r.aggregateSeq ?? 0);
    const ultima = Math.max(this.contadoresEnMemoria.get(aggregateId) ?? 0, 0, ...usadas);
    this.contadoresEnMemoria.set(aggregateId, ultima + 1);
    return ultima + 1;
  }

  /**
   * Encola una operación en la base de datos local SQLite bajo una transacción exclusiva.
   * Es idempotente por `operationId`: encolar dos veces la misma operación no la duplica
   * ni le cambia la secuencia o el estado.
   */
  async encolar(
    operacion: OperacionSync,
    opciones?: OpcionesEncolarOutbox,
  ): Promise<OutboxRecord> {
    if (this.usuarioId !== undefined && operacion.actorId !== this.usuarioId) {
      throw new Error('La operación pertenece a otro técnico.');
    }
    const enMemoria = this.cola.find((r) => r.operacion.operationId === operacion.operationId);
    if (enMemoria) {
      return enMemoria;
    }

    const prioridad = opciones?.priority ?? 'HIGH';
    const aggregateType = opciones?.aggregateType ?? 'INSPECCION';
    const record: OutboxRecord = {
      operacion,
      intentos: 0,
      sincronizado: false,
      aggregateSeq: undefined,
      priority: prioridad,
    };

    if (this.db) {
      const existente = await this.db.withExclusiveTransactionAsync(async (tx) => {
        const previa = await tx.getFirstAsync<{ aggregate_seq: number; status: string }>(
          `SELECT aggregate_seq, status FROM sync_outbox WHERE operation_id = ?;`,
          [operacion.operationId],
        );
        if (previa) {
          return previa;
        }

        const seq = await this.reservarSecuencia(
          tx,
          operacion.agregadoId,
          opciones?.aggregateSeq,
        );
        record.aggregateSeq = seq;

        await tx.runAsync(
          `INSERT INTO sync_outbox (
            operation_id,
            device_id,
            user_id,
            aggregate_type,
            aggregate_id,
            operation_type,
            base_version,
            payload_kind,
            changed_fields_json,
            payload_json,
            aggregate_seq,
            priority,
            depends_on_operation_id,
            created_at_local,
            attempt_count,
            last_attempt_at,
            next_retry_at,
            status,
            last_error_code,
            last_error_message_sanitized
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            operacion.operationId,
            opciones?.deviceId ?? 'device-local-id',
            operacion.actorId,
            aggregateType,
            operacion.agregadoId,
            operacion.tipo,
            opciones?.baseVersion ?? 0,
            'FULL',
            null,
            JSON.stringify(operacion.payload),
            seq,
            prioridad,
            null,
            operacion.clienteTimestamp,
            0,
            null,
            null,
            'PENDING',
            null,
            null,
          ],
        );
        return null;
      });

      if (existente) {
        // Ya estaba en disco (por ejemplo, otra instancia de la cola la encoló).
        return {
          ...record,
          aggregateSeq: existente.aggregate_seq,
          sincronizado: existente.status === 'SYNCED',
          rechazado: existente.status === 'REJECTED',
        };
      }
    } else {
      record.aggregateSeq = opciones?.aggregateSeq ?? this.siguienteSecuenciaEnMemoria(operacion.agregadoId);
    }

    this.cola.push(record);
    await this.persistir();
    return record;
  }

  obtenerPendientes(): OutboxRecord[] {
    return this.cola.filter((op) => !op.sincronizado && !op.rechazado &&
      (this.usuarioId === undefined || op.operacion.actorId === this.usuarioId));
  }

  /**
   * Operaciones PENDING de un agregado según el disco, no la memoria: otras instancias de la cola (la transacción que
   * finaliza un servicio, el registro de una firma) encolan sin pasar por esta. El cierre de la inspección se decide
   * con este número, para no cerrar en el servidor antes de que lleguen los datos.
   */
  async contarPendientes(aggregateId: string): Promise<number> {
    if (this.db) {
      const fila = await this.db.getFirstAsync<{ total: number }>(
        `SELECT COUNT(*) AS total FROM sync_outbox WHERE aggregate_id = ? AND status = 'PENDING'${this.filtroUsuario};`,
        [aggregateId, ...this.parametrosUsuario],
      );
      return Number(fila?.total ?? 0);
    }
    return this.obtenerPendientes().filter((r) => r.operacion.agregadoId === aggregateId).length;
  }

  obtenerRechazadas(): OutboxRecord[] {
    return this.cola.filter((op) => Boolean(op.rechazado));
  }

  /**
   * Operaciones de un agregado que el servidor no aceptó y quedaron apartadas (FAILED o REJECTED): mientras haya alguna,
   * la inspección no se puede cerrar porque le faltarían datos.
   */
  async contarRechazadas(aggregateId: string): Promise<number> {
    if (this.db) {
      const fila = await this.db.getFirstAsync<{ total: number }>(
        `SELECT COUNT(*) AS total FROM sync_outbox WHERE aggregate_id = ? AND status IN ('FAILED', 'REJECTED')${this.filtroUsuario};`,
        [aggregateId, ...this.parametrosUsuario],
      );
      return Number(fila?.total ?? 0);
    }
    return this.cola.filter((r) => r.operacion.agregadoId === aggregateId && r.rechazado).length;
  }

  async marcarSincronizadas(ids: string[]): Promise<void> {
    if (ids.length === 0) return;

    if (this.db) {
      await this.db.withExclusiveTransactionAsync(async (tx) => {
        for (const id of ids) {
          await tx.runAsync(
            `UPDATE sync_outbox SET status = 'SYNCED' WHERE operation_id = ?${this.filtroUsuario};`,
            [id, ...this.parametrosUsuario],
          );
        }
      });
    }

    const idSet = new Set(ids);
    const siguienteCola = this.cola.map((record) =>
      idSet.has(record.operacion.operationId) ? { ...record, sincronizado: true } : record,
    );

    if (this.storage) {
      await this.storage.setItem(this.storageKey, JSON.stringify(siguienteCola));
    }

    this.cola = siguienteCola;
  }

  async limpiarSincronizados(): Promise<void> {
    if (this.db) {
      await this.db.withExclusiveTransactionAsync(async (tx) => {
        await tx.runAsync(`DELETE FROM sync_outbox WHERE status = 'SYNCED'${this.filtroUsuario};`, this.parametrosUsuario);
      });
    }

    const siguienteCola = this.cola.filter((op) => !op.sincronizado);

    if (this.storage) {
      await this.storage.setItem(this.storageKey, JSON.stringify(siguienteCola));
    }

    this.cola = siguienteCola;
  }

  /**
   * Envía las operaciones pendientes de un agregado, en orden de secuencia, partidas en tramos que no superan el tope
   * de bytes por pedido. Cada tramo se confirma aparte. Ante un rechazo:
   * - 413 (demasiado grande): el tramo se parte en dos y se reintenta; una operación que sola no cabe queda FAILED.
   * - 400/404/410/422 (validación): el tramo se parte hasta aislar la operación inválida; solo esa queda FAILED.
   *   Las posteriores sobre lo mismo (misma estación, mismo tipo de registro) quedan FAILED (DEPENDE_DE_FALLIDA) sin
   *   enviarse, para que `reintentarFallidas` las reenvíe en el orden original; las demás siguen.
   * - 403: todo lo pendiente del agregado queda FAILED (SIN_PERMISO) y se lanza PermisoDenegadoError.
   * - 409: la inspección se cerró en el servidor (REJECTED, borrador bloqueado). 401: sesión vencida.
   * - red o 5xx: el envío se detiene (para no desordenar) y lo que falta sigue pendiente.
   * Devuelve las respuestas acumuladas, o null si nada llegó.
   */
  async enviarLote(
    apiUrl: string,
    inspeccionId: string,
    fetchFn: typeof fetch = fetch,
    onInspeccionCerrada?: (inspeccionId: string, motivo: string) => void | Promise<void>,
    opciones?: OpcionesEnvioLote,
  ): Promise<LoteSyncResponse | null> {
    // Dentro de una inspección el orden lo da la secuencia, no la prioridad.
    // En el teléfono las operaciones se agrupan por el id con que se registraron (el del servicio); al enviarlas
    // se declaran con el id de la inspección del servidor.
    const agregadoLocal = opciones?.agregadoLocalId ?? inspeccionId;
    const ordenadas = this.obtenerPendientes()
      .filter((r) => r.operacion.agregadoId === agregadoLocal)
      .sort((a, b) => (a.aggregateSeq ?? 0) - (b.aggregateSeq ?? 0));
    const ahora = new Date().toISOString();
    // Una operación diferida retiene también a las posteriores para preservar el orden del agregado.
    const primeraDiferida = ordenadas.findIndex((r) => r.proximoReintento && r.proximoReintento > ahora);
    const pendientes = primeraDiferida === -1 ? ordenadas : ordenadas.slice(0, primeraDiferida);
    if (pendientes.length === 0) return null;

    // Lo que ya quedó FAILED (en esta pasada o antes) retiene a las operaciones posteriores sobre lo mismo.
    const bloqueadas = await this.clavesFallidas(agregadoLocal);
    const tramos = this.partirPorTamano(pendientes, inspeccionId, opciones?.limiteBytes ?? LIMITE_BYTES_LOTE);
    let acumulada: LoteSyncResponse | null = null;

    while (tramos.length > 0) {
      const candidato = tramos.shift()!;
      const retenidas = candidato.filter((r) => dependeDe(r, bloqueadas));
      if (retenidas.length > 0) {
        await this.apartar(
          retenidas.map((r) => r.operacion.operationId),
          'FAILED',
          'Retenida: una operación anterior sobre los mismos datos fue rechazada. Se reenvía con Reintentar.',
          CODIGO_DEPENDE_DE_FALLIDA,
        );
      }
      const tramo = candidato.filter((r) => !retenidas.includes(r));
      if (tramo.length === 0) continue;
      const resultado = await this.enviarTramo(apiUrl, inspeccionId, tramo, fetchFn, opciones?.token);

      if (resultado.tipo === 'ok') {
        await this.registrarAceptado(resultado.respuesta);
        acumulada = acumular(acumulada, resultado.respuesta);
        continue;
      }

      const restantes = [...tramo, ...tramos.flat()];
      if (resultado.tipo === 'red') {
        await this.registrarIntentoFallido(tramo, resultado.motivo);
        return acumulada;
      }

      const { status, motivo } = resultado;
      log.warn(`Lote de ${inspeccionId} rechazado: ${motivo}`);
      if (status === 401) {
        // Sesión vencida: las operaciones siguen pendientes y se envían al volver a iniciar sesión.
        await this.registrarIntentoFallido(tramo, motivo, { sesionVencida: true });
        throw new SesionVencidaError();
      }
      if (status === 409) {
        // Solo HTTP 409 indica cierre definitivo en el servidor (§8.2).
        await this.registrarIntentoFallido(restantes, motivo, { inspeccionId });
        if (onInspeccionCerrada) await onInspeccionCerrada(inspeccionId, motivo);
        return null;
      }
      if (status === 403) {
        // Reenviar no cambia nada hasta que el supervisor asigne al técnico: se aparta sin borrar y se avisa.
        await this.apartar(restantes.map((p) => p.operacion.operationId), 'FAILED', motivo, CODIGO_SIN_PERMISO);
        throw new PermisoDenegadoError(motivo);
      }
      if (status === 413 || esRechazoDeValidacion(status)) {
        if (tramo.length > 1) {
          // Se parte el tramo en dos, en orden, para achicar el pedido o aislar la operación inválida.
          const mitad = Math.ceil(tramo.length / 2);
          tramos.unshift(tramo.slice(0, mitad), tramo.slice(mitad));
          continue;
        }
        await this.apartar(
          [tramo[0].operacion.operationId],
          'FAILED',
          motivo,
          status === 413 ? CODIGO_DEMASIADO_GRANDE : CODIGO_RECHAZO_VALIDACION,
        );
        for (const clave of clavesDeDependencia(tramo[0].operacion.tipo, tramo[0].operacion.payload)) bloqueadas.add(clave);
        continue;
      }
      // 5xx, 429 y demás: transitorio. Se detiene para no desordenar; lo que falta sigue pendiente.
      await this.registrarIntentoFallido(tramo, motivo);
      return acumulada;
    }
    return acumulada;
  }

  /** Claves de dependencia de las operaciones FAILED de un agregado (las que retienen a las posteriores). */
  private async clavesFallidas(aggregateId: string): Promise<Set<string>> {
    const claves = new Set<string>();
    if (!this.db) return claves;
    const filas = await this.db.getAllAsync<{ operation_type: string; payload_json: string }>(
      `SELECT operation_type, payload_json FROM sync_outbox WHERE aggregate_id = ? AND status = 'FAILED'${this.filtroUsuario};`,
      [aggregateId, ...this.parametrosUsuario],
    );
    for (const fila of filas) {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(fila.payload_json);
      } catch {
        // Un payload ilegible no deja saber qué toca: se conserva al menos la clave por tipo.
      }
      for (const clave of clavesDeDependencia(fila.operation_type, payload)) claves.add(clave);
    }
    return claves;
  }

  /** Parte las operaciones (ya en orden) en tramos cuyo cuerpo JSON no supera el tope; una operación mayor va sola. */
  private partirPorTamano(pendientes: OutboxRecord[], inspeccionId: string, limiteBytes: number): OutboxRecord[][] {
    const base = bytesUtf8(JSON.stringify({ inspeccionId, operaciones: [] }));
    const tramos: OutboxRecord[][] = [];
    let actual: OutboxRecord[] = [];
    let bytes = base;
    for (const p of pendientes) {
      const tamano = bytesUtf8(JSON.stringify({ ...p.operacion, agregadoId: inspeccionId })) + 1;
      if (actual.length > 0 && bytes + tamano > limiteBytes) {
        tramos.push(actual);
        actual = [];
        bytes = base;
      }
      actual.push(p);
      bytes += tamano;
    }
    if (actual.length > 0) tramos.push(actual);
    return tramos;
  }

  private async enviarTramo(
    apiUrl: string,
    inspeccionId: string,
    tramo: OutboxRecord[],
    fetchFn: typeof fetch,
    token?: string,
  ): Promise<ResultadoTramo> {
    const loteRequest: LoteSyncRequest = {
      inspeccionId,
      operaciones: tramo.map((p) => ({ ...p.operacion, agregadoId: inspeccionId })),
    };
    try {
      return await fetchConTimeout<ResultadoTramo>(fetchFn, `${apiUrl}/api/operaciones/inspecciones/${inspeccionId}/sincronizar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(loteRequest),
      }, TIMEOUT_SYNC_MS, async (response) => {
        if (!response.ok) {
          let detalleError = response.statusText || 'El servidor rechazó el envío';
          let codigo: unknown;
          try {
            const jsonError = (await response.json()) as { message?: unknown; codigo?: unknown } | undefined;
            const mensajes = Array.isArray(jsonError?.message) ? jsonError.message : [jsonError?.message];
            detalleError = mensajes.filter((m): m is string => typeof m === 'string' && Boolean(m.trim())).join('\n') || detalleError;
            codigo = jsonError?.codigo;
          } catch {
            // Fallback a statusText
          }
          // D1: el motivo que ve el técnico dice qué hacer, sin identificadores ni código HTTP.
          const definitivo = [400, 403, 404, 409, 410, 422].includes(response.status);
          return {
            tipo: 'rechazo',
            status: response.status,
            motivo: definitivo ? traducirRechazo({ codigo, mensaje: detalleError }) : `HTTP ${response.status}: ${detalleError}`,
          };
        }
        return { tipo: 'ok', respuesta: LoteSyncResponseSchema.parse(await response.json()) };
      });
    } catch (err) {
      return { tipo: 'red', motivo: err instanceof Error && err.message ? err.message : 'Error de red' };
    }
  }

  /** El servidor ya aceptó el tramo: de aquí en adelante un fallo es local y no cuenta como intento fallido. */
  private async registrarAceptado(resBody: LoteSyncResponse): Promise<void> {
    try {
      const exitosos = [...resBody.procesadas, ...resBody.omitidasIdempotentes];
      await this.marcarSincronizadas(exitosos);
      // El servidor ya resolvió estos conflictos (prevaleció otra versión): no se reenvían.
      const resueltos = resBody.conflictos
        .map((c) => c.operationId)
        .filter((id) => !exitosos.includes(id));
      if (resueltos.length > 0) {
        const motivos = resBody.conflictos.map((c) => c.motivo).join(' | ');
        await this.apartar(resueltos, 'CONFLICT', motivos);
      }
      await this.limpiarSincronizados();
    } catch (causa) {
      throw new ErrorPersistenciaLocal(
        'El servidor aceptó el lote, pero no se pudo guardar el resultado en la base local. Las operaciones no se contaron como intento fallido.',
        causa,
      );
    }
  }

  /**
   * Aparta como FAILED todo lo pendiente de un agregado (p. ej. el servidor no deja al técnico abrir la inspección,
   * 403). No borra nada: se reenvía con `reintentarFallidas`.
   */
  async apartarPendientes(aggregateId: string, motivo: string, codigo: string): Promise<number> {
    const ids = this.obtenerPendientes()
      .filter((r) => r.operacion.agregadoId === aggregateId)
      .map((r) => r.operacion.operationId);
    await this.apartar(ids, 'FAILED', motivo, codigo);
    return ids.length;
  }

  async rechazarPorInspeccionCerrada(aggregateId: string, motivo: string): Promise<void> {
    await this.apartar(
      this.obtenerPendientes().filter((r) => r.operacion.agregadoId === aggregateId).map((r) => r.operacion.operationId),
      'REJECTED', motivo, 'INSPECCION_CERRADA',
    );
  }

  async listarRechazos(): Promise<RechazoOutbox[]> {
    if (!this.db) return [];
    return this.db.getAllAsync<RechazoOutbox>(
      `SELECT aggregate_id AS servicioId, last_error_message_sanitized AS motivo
       FROM sync_outbox WHERE status IN ('FAILED', 'REJECTED')${this.filtroUsuario}
       ORDER BY created_at_local, aggregate_seq;`,
      this.parametrosUsuario,
    );
  }

  async descartarRechazos(aggregateId: string): Promise<void> {
    // Una evidencia descartada tampoco se debe subir por separado en la próxima pasada.
    await this.db?.runAsync(
      `UPDATE files_local SET upload_status = 'REJECTED'
       WHERE upload_status = 'PENDING' AND file_id IN (
         SELECT CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.fileId') END
         FROM sync_outbox WHERE status IN ('FAILED', 'REJECTED') AND aggregate_id = ?
           AND operation_type = 'REGISTRO_ARCHIVO'${this.filtroUsuario}
       );`,
      [aggregateId, ...this.parametrosUsuario],
    );
    await this.db?.runAsync(
      `DELETE FROM sync_outbox WHERE status IN ('FAILED', 'REJECTED') AND aggregate_id = ?${this.filtroUsuario};`,
      [aggregateId, ...this.parametrosUsuario],
    );
  }

  /** Operaciones FAILED (de un agregado o de todos, y opcionalmente con un código): las que esperan revisión o un reintento manual. */
  async contarFallidas(aggregateId?: string, codigo?: string): Promise<number> {
    if (!this.db) return 0;
    const parametros = [...(aggregateId ? [aggregateId] : []), ...(codigo ? [codigo] : []), ...this.parametrosUsuario];
    const fila = await this.db.getFirstAsync<{ total: number }>(
      `SELECT COUNT(*) AS total FROM sync_outbox WHERE status = 'FAILED'${aggregateId ? ' AND aggregate_id = ?' : ''}${codigo ? ' AND last_error_code = ?' : ''}${this.filtroUsuario};`,
      parametros,
    );
    return Number(fila?.total ?? 0);
  }

  /**
   * Devuelve a la cola las operaciones FAILED (de un agregado o de todas) para reenviarlas en la próxima pasada.
   * Las CONFLICT no se tocan. Las REJECTED solo se reintentan mediante la acción explícita de un servicio.
   */
  async reintentarFallidas(aggregateId?: string, incluirRechazadas = false): Promise<number> {
    if (!this.db) return 0;
    const filtro = aggregateId ? ' AND aggregate_id = ?' : '';
    const estados = incluirRechazadas ? "status IN ('FAILED', 'REJECTED')" : "status = 'FAILED'";
    const { changes } = await this.db.runAsync(
      `UPDATE sync_outbox SET status = 'PENDING', last_error_code = NULL, next_retry_at = NULL
       WHERE (${estados} OR (status = 'PENDING' AND next_retry_at IS NOT NULL))${filtro}${this.filtroUsuario};`,
      [...(aggregateId ? [aggregateId] : []), ...this.parametrosUsuario],
    );
    await this.inicializar();
    return changes;
  }

  /**
   * Saca operaciones de la cola de envío sin borrarlas: quedan en SQLite con el estado y el motivo,
   * para que se puedan revisar (FAILED o CONFLICT) y no se reenvíen.
   */
  private async apartar(
    ids: string[],
    estado: 'FAILED' | 'CONFLICT' | 'REJECTED',
    motivo: string,
    codigo: string | null = null,
  ): Promise<void> {
    if (ids.length === 0) return;
    if (this.db) {
      await this.db.withExclusiveTransactionAsync(async (tx) => {
        for (const id of ids) {
          await tx.runAsync(
            `UPDATE sync_outbox SET status = ?, last_error_message_sanitized = ?, last_error_code = ? WHERE operation_id = ?${this.filtroUsuario};`,
            [estado, motivo, codigo, id, ...this.parametrosUsuario],
          );
        }
      });
    }
    const set = new Set(ids);
    const siguiente = this.cola.flatMap((r) => {
      if (!set.has(r.operacion.operationId)) return [r];
      return !this.db && estado === 'REJECTED' ? [{ ...r, rechazado: true, ultimoError: motivo }] : [];
    });
    if (this.storage) {
      await this.storage.setItem(this.storageKey, JSON.stringify(siguiente));
    }
    this.cola = siguiente;
  }

  /**
   * Registra un intento fallido (red o servidor). Escribe primero en SQLite y solo después
   * actualiza la memoria, para que ambas queden consistentes si la escritura falla.
   * Con `cierre` (HTTP 409) las operaciones pasan a REJECTED y el borrador local se bloquea (§8.2).
   */
  private async registrarIntentoFallido(
    pendientes: OutboxRecord[],
    errorMsg: string,
    opciones: { inspeccionId?: string; sesionVencida?: boolean } = {},
  ): Promise<void> {
    const instante = Date.now();
    const ahora = new Date(instante).toISOString();
    const cierre = opciones.inspeccionId;
    const siguientes = pendientes.map((item) => ({
      item,
      intentos: item.intentos + 1,
      proximoReintento: cierre || opciones.sesionVencida ? null : new Date(
        instante + ESPERAS_REINTENTO_MS[Math.min(item.intentos, ESPERAS_REINTENTO_MS.length - 1)],
      ).toISOString(),
    }));

    try {
      if (this.db) {
        await this.db.withExclusiveTransactionAsync(async (tx) => {
          for (const { item, proximoReintento } of siguientes) {
            await tx.runAsync(
              `UPDATE sync_outbox 
               SET attempt_count = attempt_count + 1,
                   last_attempt_at = ?,
                   last_error_code = ?,
                   last_error_message_sanitized = ?,
                   next_retry_at = ?,
                   status = ?
               WHERE operation_id = ?${this.filtroUsuario};`,
              [
                ahora,
                cierre ? 'INSPECCION_CERRADA' : null,
                errorMsg,
                proximoReintento,
                cierre ? 'REJECTED' : 'PENDING',
                item.operacion.operationId,
                ...this.parametrosUsuario,
              ],
            );
          }

          if (cierre) {
            await tx.runAsync(
              `UPDATE borradores_inspeccion 
               SET sync_status = 'LOCKED',
                   actualizado_en = ?
               WHERE servicio_id = ?${this.usuarioId === undefined ? '' : ' AND usuario_id = ?'};`,
              [ahora, cierre, ...this.parametrosUsuario],
            );
          }
        });
      }
      if (this.storage) {
        const copia = this.cola.map((r) => {
          const s = siguientes.find((x) => x.item === r);
          if (!s) return r;
          return {
            ...r,
            intentos: s.intentos,
            proximoReintento: s.proximoReintento,
            ultimoError: errorMsg,
            ...(cierre ? { sincronizado: false, rechazado: true } : {}),
          };
        });
        await this.storage.setItem(this.storageKey, JSON.stringify(copia));
      }
    } catch (causa) {
      throw new ErrorPersistenciaLocal(
        `No se pudo registrar el intento fallido en el almacenamiento local (error original: ${errorMsg}).`,
        causa,
      );
    }

    for (const { item, intentos, proximoReintento } of siguientes) {
      item.intentos = intentos;
      item.proximoReintento = proximoReintento;
      item.ultimoError = errorMsg;
      if (cierre) {
        item.sincronizado = false;
        item.rechazado = true;
      }
    }
  }
}

/** Junta las respuestas de los tramos de un mismo lote; el estado del mapa es el del último tramo. */
function acumular(previa: LoteSyncResponse | null, nueva: LoteSyncResponse): LoteSyncResponse {
  if (!previa) return nueva;
  return {
    ...nueva,
    procesadas: [...previa.procesadas, ...nueva.procesadas],
    omitidasIdempotentes: [...previa.omitidasIdempotentes, ...nueva.omitidasIdempotentes],
    conflictos: [...previa.conflictos, ...nueva.conflictos],
    mapa: nueva.mapa ?? previa.mapa,
  };
}
