import { describe, it, expect, afterEach } from 'vitest';
import { MemorySqliteAdapter, MIGRACIONES, ejecutarMigraciones } from '../../../shared/db/sqlite';
import { EnviosServicioRepository } from './envios-servicio.repository';
import { ArchivosLocalRepository } from './archivos-local.repository';
import { reclamarPendientesSinTecnico } from './pendientes-sin-tecnico';

const AHORA = '2026-12-01T10:00:00.000Z';

async function baseEnVersion(version: number): Promise<MemorySqliteAdapter> {
  const db = new MemorySqliteAdapter();
  for (const m of MIGRACIONES.filter((x) => x.version <= version)) await m.ejecutar(db);
  await db.execAsync(`PRAGMA user_version = ${version};`);
  return db;
}

async function insertarArchivo(db: MemorySqliteAdapter, fileId: string, servicioId: string, usuarioId?: string | null) {
  const columnas = usuarioId === undefined ? '' : ', usuario_id';
  const valores = usuarioId === undefined ? '' : ', ?';
  await db.runAsync(
    `INSERT INTO files_local (file_id, inspection_id, file_type, local_path_relative, sha256, size_bytes, mime_type,
       upload_status, captured_at${columnas})
     VALUES (?, ?, 'FOTO', 'fotos/a.jpg', 'abc', 10, 'image/jpeg', 'PENDING', ?${valores});`,
    [fileId, servicioId, AHORA, ...(usuarioId === undefined ? [] : [usuarioId])],
  );
}

describe('Pendientes sin técnico tras actualizar la app (migración v10)', () => {
  let db: MemorySqliteAdapter | undefined;
  afterEach(async () => {
    await db?.closeAsync();
    db = undefined;
  });

  it('la migración atribuye al dueño del borrador el cierre pendiente y las fotos que v10 no pudo atribuir', async () => {
    db = await baseEnVersion(9);
    await db.runAsync(
      `INSERT INTO borradores_inspeccion (servicio_id, usuario_id, observaciones, actualizado_en) VALUES (?, ?, '', ?);`,
      ['servicio-1', 'tec-A', AHORA],
    );
    await db.runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, cierre_payload_json, actualizado_en)
       VALUES (?, NULL, 'PENDIENTE', '{"consumos":[]}', ?);`,
      ['servicio-1', AHORA],
    );
    await insertarArchivo(db, 'foto-1', 'servicio-1');

    await ejecutarMigraciones(db);

    expect(await new EnviosServicioRepository(db, 'tec-A').listarCierresPendientes()).toEqual(['servicio-1']);
    expect(await new ArchivosLocalRepository(db).listarPorInspeccion('servicio-1', undefined, 'tec-A')).toHaveLength(1);
  });

  it('repara las filas que v10 ya dejó con usuario vacío o nulo en teléfonos actualizados', async () => {
    db = await baseEnVersion(10);
    await db.runAsync(
      `INSERT INTO borradores_inspeccion (servicio_id, usuario_id, observaciones, actualizado_en) VALUES (?, ?, '', ?);`,
      ['servicio-1', 'tec-A', AHORA],
    );
    await db.runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, actualizado_en) VALUES (?, '', 'PENDIENTE', ?);`,
      ['servicio-1', AHORA],
    );
    await insertarArchivo(db, 'foto-1', 'servicio-1', null);
    await insertarArchivo(db, 'foto-2', 'servicio-1', '');

    await ejecutarMigraciones(db);

    expect(await new EnviosServicioRepository(db, 'tec-A').listarCierresPendientes()).toEqual(['servicio-1']);
    expect(await new ArchivosLocalRepository(db).listarPorInspeccion('servicio-1', undefined, 'tec-A')).toHaveLength(2);
  });

  it('sin dueño deducible, el técnico que inicia sesión reclama el cierre pendiente y las fotos', async () => {
    db = await baseEnVersion(10);
    await db.runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, actualizado_en) VALUES (?, '', 'PENDIENTE', ?);`,
      ['servicio-2', AHORA],
    );
    await insertarArchivo(db, 'foto-3', 'servicio-2', '');
    await ejecutarMigraciones(db);
    expect(await new EnviosServicioRepository(db, 'tec-B').listarCierresPendientes()).toEqual([]);

    const reclamados = await reclamarPendientesSinTecnico(db, 'tec-B');

    expect(reclamados).toEqual({ envios: 1, archivos: 1 });
    expect(await new EnviosServicioRepository(db, 'tec-B').listarCierresPendientes()).toEqual(['servicio-2']);
    expect(await new ArchivosLocalRepository(db).listarPorInspeccion('servicio-2', undefined, 'tec-B')).toHaveLength(1);
  });

  it('si el técnico ya tiene su propio envío del servicio, no lo pisa con el huérfano', async () => {
    db = await baseEnVersion(10);
    await ejecutarMigraciones(db);
    await db.runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, actualizado_en) VALUES (?, '', 'PENDIENTE', ?);`,
      ['servicio-3', AHORA],
    );
    await db.runAsync(
      `INSERT INTO envios_servicio (servicio_id, usuario_id, cierre, visita_id, actualizado_en) VALUES (?, 'tec-B', 'SIN_SOLICITAR', 'v', ?);`,
      ['servicio-3', AHORA],
    );

    await reclamarPendientesSinTecnico(db, 'tec-B');

    expect(await new EnviosServicioRepository(db, 'tec-B').obtener('servicio-3')).toMatchObject({ visitaId: 'v' });
  });

  it('no hace nada sin técnico', async () => {
    db = await baseEnVersion(10);
    await ejecutarMigraciones(db);
    expect(await reclamarPendientesSinTecnico(db, '')).toEqual({ envios: 0, archivos: 0 });
  });
});
