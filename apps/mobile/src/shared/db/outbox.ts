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
import { SesionVencidaError } from '../api/api-client';
import { log } from '../log';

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

/** Fallo al leer o escribir el almacenamiento local, distinto de un error de red o del servidor. */
export class ErrorPersistenciaLocal extends Error {
  constructor(mensaje: string, causa?: unknown) {
    super(mensaje, { cause: causa });
    this.name = 'ErrorPersistenciaLocal';
  }
}

/** Rechazos que no cambian al reintentar (datos inválidos, no existe, conflicto, demasiado grande). */
function esErrorHttpPermanente(status: number): boolean {
  return [400, 404, 409, 410, 413, 422].includes(status);
}

export interface OpcionesEnvioLote {
  /** Id con que se registraron las operaciones en el teléfono (el del servicio), si difiere del de la inspección. */
  agregadoLocalId?: string;
  /** Token de sesión del técnico. */
  token?: string;
}

export class OutboxQueue {
  private cola: OutboxRecord[] = [];
  private readonly contadoresEnMemoria = new Map<string, number>();
  private readonly storageKey = 'gafer_outbox_queue_v1';
  private db?: SqliteDatabasePort;
  private storage?: OutboxStorage;

  constructor(target?: SqliteDatabasePort | OutboxStorage) {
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

  /**
   * Carga las operaciones pendientes desde SQLite (o storage de fallback).
   */
  async inicializar(): Promise<void> {
    if (this.db) {
      const filas = await this.db.getAllAsync<FilaSyncOutboxDb>(
        `SELECT * FROM sync_outbox 
         WHERE status = 'PENDING'
         ORDER BY 
           CASE priority WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'NORMAL' THEN 3 ELSE 4 END ASC,
           aggregate_seq ASC,
           created_at_local ASC;`,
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
    return this.cola.filter((op) => !op.sincronizado && !op.rechazado);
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
        `SELECT COUNT(*) AS total FROM sync_outbox WHERE aggregate_id = ? AND status IN ('FAILED', 'REJECTED');`,
        [aggregateId],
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
            `UPDATE sync_outbox SET status = 'SYNCED' WHERE operation_id = ?;`,
            [id],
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
        await tx.runAsync(`DELETE FROM sync_outbox WHERE status = 'SYNCED';`);
      });
    }

    const siguienteCola = this.cola.filter((op) => !op.sincronizado);

    if (this.storage) {
      await this.storage.setItem(this.storageKey, JSON.stringify(siguienteCola));
    }

    this.cola = siguienteCola;
  }

  async enviarLote(
    apiUrl: string,
    inspeccionId: string,
    fetchFn: typeof fetch = fetch,
    onInspeccionCerrada?: (inspeccionId: string) => void | Promise<void>,
    opciones?: OpcionesEnvioLote,
  ): Promise<LoteSyncResponse | null> {
    // Dentro de una inspección el orden lo da la secuencia, no la prioridad.
    // En el teléfono las operaciones se agrupan por el id con que se registraron (el del servicio); al enviarlas
    // se declaran con el id de la inspección del servidor.
    const agregadoLocal = opciones?.agregadoLocalId ?? inspeccionId;
    const pendientes = this.obtenerPendientes()
      .filter((r) => r.operacion.agregadoId === agregadoLocal)
      .sort((a, b) => (a.aggregateSeq ?? 0) - (b.aggregateSeq ?? 0));
    if (pendientes.length === 0) return null;

    const loteRequest: LoteSyncRequest = {
      inspeccionId,
      operaciones: pendientes.map((p) => ({ ...p.operacion, agregadoId: inspeccionId })),
    };

    let resBody: LoteSyncResponse;
    try {
      const response = await fetchFn(
        `${apiUrl}/api/operaciones/inspecciones/${inspeccionId}/sincronizar`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(opciones?.token ? { Authorization: `Bearer ${opciones.token}` } : {}),
          },
          body: JSON.stringify(loteRequest),
        },
      );

      if (!response.ok) {
        let detalleError = response.statusText;
        try {
          const jsonError = (await response.json()) as { message?: string } | undefined;
          if (jsonError && typeof jsonError.message === 'string') {
            detalleError = jsonError.message;
          }
        } catch {
          // Fallback a statusText
        }
        const motivo = `HTTP ${response.status}: ${detalleError}`;
        log.warn(`Lote de ${inspeccionId} rechazado: ${motivo}`);

        if (response.status === 401) {
          // Sesión vencida: las operaciones siguen pendientes y se envían al volver a iniciar sesión.
          await this.registrarIntentoFallido(pendientes, motivo);
          throw new SesionVencidaError();
        }

        // Solo HTTP 409 Conflict indica cierre definitivo en servidor (§8.2);
        // errores transitorios 500/503 nunca deben rechazar operaciones ni bloquear borradores.
        const esInspeccionCerrada = response.status === 409;
        if (!esInspeccionCerrada && esErrorHttpPermanente(response.status)) {
          // Reenviar lo mismo daría el mismo rechazo: se aparta con su motivo en vez de reintentar para siempre.
          await this.apartar(
            pendientes.map((p) => p.operacion.operationId),
            'FAILED',
            motivo,
          );
        } else {
          await this.registrarIntentoFallido(
            pendientes,
            motivo,
            esInspeccionCerrada ? { inspeccionId } : undefined,
          );
          if (esInspeccionCerrada && onInspeccionCerrada) {
            await onInspeccionCerrada(inspeccionId);
          }
        }
        return null;
      }

      resBody = LoteSyncResponseSchema.parse(await response.json());
    } catch (err) {
      if (err instanceof ErrorPersistenciaLocal || err instanceof SesionVencidaError) throw err;
      await this.registrarIntentoFallido(
        pendientes,
        err instanceof Error && err.message ? err.message : 'Error de red',
      );
      return null;
    }

    // El servidor ya aceptó el lote: de aquí en adelante un fallo es local y no cuenta como intento fallido.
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
    return resBody;
  }

  /**
   * Saca operaciones de la cola de envío sin borrarlas: quedan en SQLite con el estado y el motivo,
   * para que se puedan revisar (FAILED o CONFLICT) y no se reenvíen.
   */
  private async apartar(ids: string[], estado: 'FAILED' | 'CONFLICT', motivo: string): Promise<void> {
    if (ids.length === 0) return;
    if (this.db) {
      await this.db.withExclusiveTransactionAsync(async (tx) => {
        for (const id of ids) {
          await tx.runAsync(
            `UPDATE sync_outbox SET status = ?, last_error_message_sanitized = ? WHERE operation_id = ?;`,
            [estado, motivo, id],
          );
        }
      });
    }
    const set = new Set(ids);
    const siguiente = this.cola.filter((r) => !set.has(r.operacion.operationId));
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
    cierre?: { inspeccionId: string },
  ): Promise<void> {
    const ahora = new Date().toISOString();
    const siguientes = pendientes.map((item) => ({
      item,
      intentos: item.intentos + 1,
    }));

    try {
      if (this.db) {
        await this.db.withExclusiveTransactionAsync(async (tx) => {
          for (const { item } of siguientes) {
            await tx.runAsync(
              `UPDATE sync_outbox 
               SET attempt_count = attempt_count + 1,
                   last_attempt_at = ?,
                   last_error_code = ?,
                   last_error_message_sanitized = ?,
                   status = ?
               WHERE operation_id = ?;`,
              [
                ahora,
                cierre ? 'INSPECCION_CERRADA' : null,
                errorMsg,
                cierre ? 'REJECTED' : 'PENDING',
                item.operacion.operationId,
              ],
            );
          }

          if (cierre) {
            await tx.runAsync(
              `UPDATE borradores_inspeccion 
               SET sync_status = 'LOCKED',
                   actualizado_en = ?
               WHERE servicio_id = ?;`,
              [ahora, cierre.inspeccionId],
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

    for (const { item, intentos } of siguientes) {
      item.intentos = intentos;
      item.ultimoError = errorMsg;
      if (cierre) {
        item.sincronizado = false;
        item.rechazado = true;
      }
    }
  }
}
