import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ejecutarMigraciones, MemorySqliteAdapter } from '../../../shared/db/sqlite';
import { MemoryFilesystemAdapter } from '../../../shared/storage/filesystem';
import { limpiarArchivosLocales } from './limpieza-archivos-locales';

const ANTIGUA = '2026-11-01T00:00:00.000Z';
const RECIENTE = '2026-12-25T00:00:00.000Z';
const AHORA = Date.parse('2026-12-28T00:00:00.000Z');

describe('Limpieza local optativa', () => {
  let db: MemorySqliteAdapter;
  let fs: MemoryFilesystemAdapter;

  beforeEach(async () => {
    db = new MemorySqliteAdapter();
    await ejecutarMigraciones(db);
    fs = new MemoryFilesystemAdapter();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await db.closeAsync();
  });

  async function guardar(id: string, {
    fecha = ANTIGUA, estado = 'UPLOADED', confirmado = true, usuario = 'ana', fijado = 0, ruta = `${id}.jpg`,
  } = {}) {
    await db.runAsync(`INSERT INTO files_local (file_id, inspection_id, file_type, local_path_relative,
      sha256, size_bytes, mime_type, captured_at, confirmed_at, upload_status, usuario_id, pinned)
      VALUES (?, ?, 'PHOTO', ?, 'sha', 1, 'image/jpeg', ?, ?, ?, ?, ?);`,
    [id, id, ruta, fecha, confirmado ? fecha : null, estado, usuario, fijado]);
    await fs.escribir(ruta, new Uint8Array([1]));
  }

  it.each([undefined, '', '0', '-7'])('queda desactivada con configuración %s', async dias => {
    vi.stubEnv('EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS', dias);
    await guardar('elegible');
    expect(await limpiarArchivosLocales('ana', { db, fs, ahora: AHORA })).toBe(0);
    expect(await fs.existe('elegible.jpg')).toBe(true);
  });

  it('solo borra binarios elegibles y conserva metadata y datos protegidos', async () => {
    vi.stubEnv('EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS', '10');
    await guardar('elegible');
    await guardar('reciente', { fecha: RECIENTE });
    await guardar('sin-subir', { estado: 'PENDING' });
    await guardar('sin-confirmar', { confirmado: false });
    await guardar('otro-usuario', { usuario: 'luis' });
    await guardar('fijado', { fijado: 1 });
    await guardar('borrador');
    await guardar('operacion');
    await guardar('cierre');
    await guardar('compartido');
    await guardar('referencia', { ruta: 'compartido.jpg', usuario: 'luis', confirmado: false });
    await db.runAsync("INSERT INTO borradores_inspeccion (servicio_id, usuario_id, actualizado_en) VALUES ('borrador', 'luis', ?);", [ANTIGUA]);
    await db.runAsync(`INSERT INTO sync_outbox (operation_id, device_id, user_id, aggregate_type, aggregate_id, operation_type, payload_json, created_at_local)
      VALUES ('op', 'equipo', 'ana', 'INSPECCION', 'operacion', 'REGISTRO_ARCHIVO', '{}', ?);`, [ANTIGUA]);
    await db.runAsync("INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, actualizado_en) VALUES ('cierre', 'ana', 'PENDIENTE', ?);", [ANTIGUA]);

    expect(await limpiarArchivosLocales('ana', { db, fs, ahora: AHORA })).toBe(1);
    expect(await fs.listar()).toEqual(expect.arrayContaining([
      'reciente.jpg', 'sin-subir.jpg', 'sin-confirmar.jpg', 'otro-usuario.jpg', 'fijado.jpg',
      'borrador.jpg', 'operacion.jpg', 'cierre.jpg', 'compartido.jpg',
    ]));
    expect(await fs.existe('elegible.jpg')).toBe(false);
    expect(await db.getFirstAsync("SELECT upload_status FROM files_local WHERE file_id = 'elegible';")).toEqual({ upload_status: 'UPLOADED' });
    expect(await limpiarArchivosLocales('ana', { db, fs, ahora: AHORA })).toBe(0);
  });
});
