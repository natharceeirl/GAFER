/**
 * GAFER Mobile — Migraciones SQLite Versionadas (PRAGMA user_version)
 * Cumple con la Guía de Arquitectura Offline-First Rev 2 (Secciones 5.5, 6 y 17).
 */

import { SqliteDatabasePort } from './database-port';

export const ESQUEMA_VERSION_ACTUAL = 13;

export interface Migracion {
  version: number;
  descripcion: string;
  ejecutar: (db: SqliteDatabasePort) => Promise<void>;
}

export const MIGRACIONES: Migracion[] = [
  {
    version: 1,
    descripcion: 'Esquema base v1: metadata, borradores, sync_outbox, sync_conflicts y files_local',
    ejecutar: async (db: SqliteDatabasePort) => {
      // 1. Tabla sync_metadata (Sección 6.4)
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS sync_metadata (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);

      // 2. Tabla borradores_inspeccion (Proyección local durable de inspección en curso)
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS borradores_inspeccion (
          servicio_id TEXT PRIMARY KEY,
          cliente_razon_social TEXT,
          sede_nombre TEXT,
          numero_orden TEXT,
          servicio_tipo TEXT,
          observaciones TEXT NOT NULL DEFAULT '',
          datos_json TEXT,
          actualizado_en TEXT NOT NULL,
          server_version INTEGER NOT NULL DEFAULT 0,
          sync_status TEXT NOT NULL DEFAULT 'PENDING_SYNC'
        );
      `);

      // 3. Tabla sync_outbox (Sección 6.1 — 18 campos contractuales de sincronización)
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS sync_outbox (
          operation_id TEXT PRIMARY KEY,
          device_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          aggregate_type TEXT NOT NULL,
          aggregate_id TEXT NOT NULL,
          operation_type TEXT NOT NULL,
          base_version INTEGER NOT NULL DEFAULT 0,
          payload_kind TEXT NOT NULL DEFAULT 'FULL',
          changed_fields_json TEXT,
          payload_json TEXT NOT NULL,
          aggregate_seq INTEGER NOT NULL DEFAULT 1,
          priority TEXT NOT NULL DEFAULT 'HIGH',
          depends_on_operation_id TEXT,
          created_at_local TEXT NOT NULL,
          attempt_count INTEGER NOT NULL DEFAULT 0,
          last_attempt_at TEXT,
          next_retry_at TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING',
          last_error_code TEXT,
          last_error_message_sanitized TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_outbox_status_priority_seq 
          ON sync_outbox(status, priority, aggregate_seq);

        CREATE INDEX IF NOT EXISTS idx_outbox_aggregate 
          ON sync_outbox(aggregate_type, aggregate_id, aggregate_seq);
      `);

      // 4. Tabla sync_conflicts (Sección 6.2 — registro durable de discrepancias)
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS sync_conflicts (
          conflict_id TEXT PRIMARY KEY,
          operation_id TEXT NOT NULL,
          aggregate_type TEXT NOT NULL,
          aggregate_id TEXT NOT NULL,
          base_snapshot_json TEXT,
          local_snapshot_json TEXT,
          server_snapshot_json TEXT,
          conflict_fields_json TEXT,
          server_version INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'OPEN',
          resolved_by TEXT,
          resolved_at TEXT,
          resolution_note TEXT
        );
      `);

      // 5. Tabla files_local (Sección 6.3 — rutas relativas para almacenamiento privado)
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS files_local (
          file_id TEXT PRIMARY KEY,
          inspection_id TEXT NOT NULL,
          file_type TEXT NOT NULL,
          local_path_relative TEXT NOT NULL,
          pinned INTEGER NOT NULL DEFAULT 0,
          remote_file_id TEXT,
          sha256 TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          mime_type TEXT NOT NULL,
          upload_status TEXT NOT NULL DEFAULT 'PENDING',
          retention_state TEXT NOT NULL DEFAULT 'PENDING',
          pdf_selection_status TEXT NOT NULL DEFAULT 'UNKNOWN',
          captured_at TEXT NOT NULL,
          uploaded_at TEXT,
          local_purge_after TEXT,
          purged_at TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_files_inspection
          ON files_local(inspection_id, upload_status);
      `);
    },
  },
  {
    version: 2,
    descripcion:
      'Borradores por usuario: usuario_id en borradores_inspeccion para no mostrar el borrador de otro técnico en un celular compartido',
    ejecutar: async (db: SqliteDatabasePort) => {
      // Las filas creadas antes de esta versión quedan con usuario_id NULL: no se
      // restauran para nadie, pero se conservan en disco para no perder datos de campo.
      await db.execAsync(`
        ALTER TABLE borradores_inspeccion ADD COLUMN usuario_id TEXT;

        CREATE INDEX IF NOT EXISTS idx_borradores_usuario_actualizado
          ON borradores_inspeccion(usuario_id, actualizado_en);
      `);
    },
  },
  {
    version: 3,
    descripcion:
      'Aislamiento estricto de borradores por usuario: clave primaria compuesta (servicio_id, usuario_id) en borradores_inspeccion',
    ejecutar: async (db: SqliteDatabasePort) => {
      // Las filas heredadas sin usuario_id se migran con '' para conservar datos de campo
      // sin exponerlos a ningún técnico autenticado ni permitir colisiones por servicio_id.
      await db.execAsync(`
        CREATE TABLE borradores_inspeccion_v3 (
          servicio_id TEXT NOT NULL,
          usuario_id TEXT NOT NULL DEFAULT '',
          cliente_razon_social TEXT,
          sede_nombre TEXT,
          numero_orden TEXT,
          servicio_tipo TEXT,
          observaciones TEXT NOT NULL DEFAULT '',
          datos_json TEXT,
          actualizado_en TEXT NOT NULL,
          server_version INTEGER NOT NULL DEFAULT 0,
          sync_status TEXT NOT NULL DEFAULT 'PENDING_SYNC',
          PRIMARY KEY (servicio_id, usuario_id)
        );

        INSERT INTO borradores_inspeccion_v3 (
          servicio_id,
          usuario_id,
          cliente_razon_social,
          sede_nombre,
          numero_orden,
          servicio_tipo,
          observaciones,
          datos_json,
          actualizado_en,
          server_version,
          sync_status
        )
        SELECT
          servicio_id,
          COALESCE(usuario_id, ''),
          cliente_razon_social,
          sede_nombre,
          numero_orden,
          servicio_tipo,
          observaciones,
          datos_json,
          actualizado_en,
          server_version,
          sync_status
        FROM borradores_inspeccion;

        DROP TABLE borradores_inspeccion;
        ALTER TABLE borradores_inspeccion_v3 RENAME TO borradores_inspeccion;

        CREATE INDEX IF NOT EXISTS idx_borradores_usuario_actualizado
          ON borradores_inspeccion(usuario_id, actualizado_en);
      `);
    },
  },
  {
    version: 4,
    descripcion: 'Agenda del técnico: última agenda recibida del servidor por usuario y fecha, para trabajar sin conexión (GAF-112)',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS agenda_cache (
          usuario_id TEXT NOT NULL,
          fecha TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          actualizado_en TEXT NOT NULL,
          PRIMARY KEY (usuario_id, fecha)
        );
      `);
    },
  },
  {
    version: 5,
    descripcion: 'Planos del proyecto: última lista recibida del servidor, para elegir el plano de cada estación sin conexión (GAF-111)',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS planos_cache (
          proyecto_id TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          actualizado_en TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 6,
    descripcion: 'Sedes activas con sus servicios: última lista recibida, para atender en sede sin conexión (GAF-113)',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS sedes_cache (
          clave TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          actualizado_en TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 7,
    descripcion:
      'Envío de cada servicio: visita atendida, inspección del servidor y cierre pendiente; y confirmación de evidencias subidas',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS envios_servicio (
          servicio_id TEXT PRIMARY KEY,
          usuario_id TEXT,
          visita_id TEXT,
          inspeccion_id TEXT,
          cierre TEXT NOT NULL DEFAULT 'SIN_SOLICITAR',
          cierre_payload_json TEXT,
          aviso_cierre TEXT,
          intentos_cierre INTEGER NOT NULL DEFAULT 0,
          ultimo_error TEXT,
          actualizado_en TEXT NOT NULL
        );

        ALTER TABLE files_local ADD COLUMN confirmed_at TEXT;
      `);
    },
  },
  {
    version: 8,
    descripcion:
      'Mapa Murino en el teléfono: planos creados sin señal (cola de creación e imagen) y último mapa de visita por plano (colores y aura)',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS planos_locales (
          id TEXT PRIMARY KEY,
          proyecto_id TEXT NOT NULL,
          nombre TEXT NOT NULL,
          imagen_ruta TEXT NOT NULL,
          ancho INTEGER NOT NULL DEFAULT 0,
          alto INTEGER NOT NULL DEFAULT 0,
          estado TEXT NOT NULL DEFAULT 'PENDIENTE_CREAR',
          clave_subida TEXT,
          intentos INTEGER NOT NULL DEFAULT 0,
          ultimo_error TEXT,
          creado_en TEXT NOT NULL,
          actualizado_en TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_planos_locales_proyecto ON planos_locales (proyecto_id);

        CREATE TABLE IF NOT EXISTS mapa_visita_cache (
          plano_id TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          actualizado_en TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 9,
    descripcion:
      'Preferencias del técnico en el teléfono: DNI, cargo y firma guardada para prellenar el personal y la firma del próximo servicio',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS preferencias_tecnico (
          usuario_id TEXT PRIMARY KEY,
          dni TEXT,
          cargo TEXT,
          firma_data_uri TEXT,
          actualizado_en TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: 10,
    descripcion: 'Aísla envíos y evidencias pendientes por técnico',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync(`
        ALTER TABLE envios_servicio RENAME TO envios_servicio_v9;
        CREATE TABLE envios_servicio (
          servicio_id TEXT NOT NULL,
          usuario_id TEXT NOT NULL,
          visita_id TEXT,
          inspeccion_id TEXT,
          cierre TEXT NOT NULL DEFAULT 'SIN_SOLICITAR',
          cierre_payload_json TEXT,
          aviso_cierre TEXT,
          intentos_cierre INTEGER NOT NULL DEFAULT 0,
          ultimo_error TEXT,
          actualizado_en TEXT NOT NULL,
          PRIMARY KEY (servicio_id, usuario_id)
        );
        INSERT INTO envios_servicio
        SELECT e.servicio_id, COALESCE(e.usuario_id, (
                 SELECT MIN(o.user_id) FROM sync_outbox o WHERE o.aggregate_id = e.servicio_id
                 HAVING COUNT(DISTINCT o.user_id) = 1
               ), ''), e.visita_id, e.inspeccion_id, e.cierre, e.cierre_payload_json,
               e.aviso_cierre, e.intentos_cierre, e.ultimo_error, e.actualizado_en
        FROM envios_servicio_v9 e;
        DROP TABLE envios_servicio_v9;

        ALTER TABLE files_local ADD COLUMN usuario_id TEXT;
        UPDATE files_local AS f SET usuario_id = COALESCE((
          SELECT o.user_id FROM sync_outbox o
          WHERE o.aggregate_id = f.inspection_id AND o.operation_type = 'REGISTRO_ARCHIVO'
            AND CASE WHEN json_valid(o.payload_json) THEN json_extract(o.payload_json, '$.fileId') END = f.file_id
          ORDER BY o.aggregate_seq DESC LIMIT 1
        ), (SELECT NULLIF(e.usuario_id, '') FROM envios_servicio e WHERE e.servicio_id = f.inspection_id));
        CREATE INDEX idx_sync_outbox_usuario ON sync_outbox (user_id, status, aggregate_id);
      `);
    },
  },
  {
    version: 11,
    descripcion:
      'Repara envíos y evidencias que v10 dejó sin técnico: se atribuyen al único técnico con borrador del servicio',
    ejecutar: async (db: SqliteDatabasePort) => {
      // Sin dueño deducible quedan vacíos: los reclama el técnico que inicia sesión (`reclamarPendientesSinTecnico`).
      await db.execAsync(`
        UPDATE OR IGNORE envios_servicio SET usuario_id = (
          SELECT MIN(b.usuario_id) FROM borradores_inspeccion b
          WHERE b.servicio_id = envios_servicio.servicio_id AND COALESCE(b.usuario_id, '') <> ''
          HAVING COUNT(DISTINCT b.usuario_id) = 1
        )
        WHERE COALESCE(usuario_id, '') = '' AND EXISTS (
          SELECT 1 FROM borradores_inspeccion b
          WHERE b.servicio_id = envios_servicio.servicio_id AND COALESCE(b.usuario_id, '') <> ''
          GROUP BY b.servicio_id HAVING COUNT(DISTINCT b.usuario_id) = 1
        );

        UPDATE files_local SET usuario_id = COALESCE(
          (SELECT MIN(e.usuario_id) FROM envios_servicio e
           WHERE e.servicio_id = files_local.inspection_id AND COALESCE(e.usuario_id, '') <> ''
           HAVING COUNT(DISTINCT e.usuario_id) = 1),
          (SELECT MIN(b.usuario_id) FROM borradores_inspeccion b
           WHERE b.servicio_id = files_local.inspection_id AND COALESCE(b.usuario_id, '') <> ''
           HAVING COUNT(DISTINCT b.usuario_id) = 1),
          usuario_id
        )
        WHERE COALESCE(usuario_id, '') = '';
      `);
    },
  },
  {
    version: 12,
    descripcion: 'Guarda lo que ya envió el cierre anterior de una corrección, para no restar dos veces el uso de un lote',
    ejecutar: async (db: SqliteDatabasePort) => {
      await db.execAsync('ALTER TABLE envios_servicio ADD COLUMN cierre_previo_json TEXT;');
    },
  },
  {
    version: 13,
    descripcion: 'Aísla los planos locales por técnico y conserva los planos anteriores sin asignar',
    ejecutar: async (db: SqliteDatabasePort) => {
      const columnas = await db.getAllAsync<{ name: string }>('PRAGMA table_info(planos_locales);');
      if (!columnas.some((c) => c.name === 'usuario_id')) {
        await db.execAsync('ALTER TABLE planos_locales ADD COLUMN usuario_id TEXT;');
      }
      await db.execAsync('CREATE INDEX IF NOT EXISTS idx_planos_locales_usuario ON planos_locales (usuario_id, estado);');
    },
  },
];

/**
 * Aplica las configuraciones de durabilidad PRAGMA obligatorias (Guía Rev 2 §5.5).
 */
export async function configurarPragmas(db: SqliteDatabasePort): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
}

/**
 * Obtiene la versión actual del esquema registrada en PRAGMA user_version.
 */
export async function obtenerVersionEsquema(db: SqliteDatabasePort): Promise<number> {
  const fila = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  return fila?.user_version ?? 0;
}

/**
 * Ejecuta el migrador secuencial y actualiza PRAGMA user_version atómicamente.
 */
export async function ejecutarMigraciones(db: SqliteDatabasePort): Promise<number> {
  await configurarPragmas(db);
  const versionActual = await obtenerVersionEsquema(db);

  for (const migracion of MIGRACIONES) {
    if (migracion.version > versionActual) {
      await db.withExclusiveTransactionAsync(async (tx) => {
        await migracion.ejecutar(tx);
        await tx.execAsync(`PRAGMA user_version = ${migracion.version};`);
      });
    }
  }

  return obtenerVersionEsquema(db);
}
