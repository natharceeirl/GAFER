import { describe, it, expect } from 'vitest';
import {
  MemorySqliteAdapter,
  MIGRACIONES,
  ejecutarMigraciones,
  obtenerVersionEsquema,
  ESQUEMA_VERSION_ACTUAL,
} from './index';
import { PlanosLocalesRepository } from '../../../features/operaciones/model/planos-locales.repository';
import { limpiarArchivosLocales } from '../../../features/operaciones/model/limpieza-archivos-locales';

describe('Migración acumulada SQLite v9 → v10 → v11 → v12 → v13', () => {
  it('conserva todos los datos pendientes, aísla usuarios, filtra planos sin dueño y mantiene GC desactivado', async () => {
    const db = new MemorySqliteAdapter();

    // 1. Llevar la base exactamente hasta v9 (esquema del APK preview 19c29f8)
    for (const mig of MIGRACIONES.filter((m) => m.version <= 9)) {
      await mig.ejecutar(db);
    }
    await db.execAsync('PRAGMA user_version = 9;');
    expect(await obtenerVersionEsquema(db)).toBe(9);

    // 2. Poblar datos ficticios representativos de dos técnicos (TEC-A y TEC-B)
    const ahora = '2026-12-05T15:00:00.000Z';

    // Preferencias (usuarios en el dispositivo)
    await db.runAsync(
      `INSERT INTO preferencias_tecnico (usuario_id, dni, cargo, firma_data_uri, actualizado_en)
       VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?);`,
      ['TEC-A', '11111111', 'TECNICO_OPERADOR', 'data:image/png;base64,AAA', ahora,
       'TEC-B', '22222222', 'TECNICO_OPERADOR', 'data:image/png;base64,BBB', ahora],
    );

    // Borradores con datos de inventario/lotes en datos_json
    await db.runAsync(
      `INSERT INTO borradores_inspeccion
         (servicio_id, usuario_id, datos_json, sync_status, actualizado_en)
       VALUES (?, ?, ?, 'PENDING_SYNC', ?), (?, ?, ?, 'PENDING_SYNC', ?);`,
      ['srv-a', 'TEC-A', JSON.stringify({ consumos: [{ insumoId: 'ins-1', lote: 'L-001', cantidad: 2 }] }), ahora,
       'srv-b', 'TEC-B', JSON.stringify({ consumos: [{ insumoId: 'ins-2', lote: 'L-002', cantidad: 1 }] }), ahora],
    );

    // Outbox pendiente (sin duplicar ni perder)
    await db.runAsync(
      `INSERT INTO sync_outbox
         (operation_id, device_id, user_id, aggregate_type, aggregate_id, operation_type, payload_json, aggregate_seq, created_at_local, status)
       VALUES (?, 'dev-1', ?, 'INSPECCION', ?, 'REGISTRO_ARCHIVO', ?, 1, ?, 'PENDING'),
              (?, 'dev-1', ?, 'INSPECCION', ?, 'CIERRE_INSPECCION', ?, 1, ?, 'PENDING');`,
      ['op-a-1', 'TEC-A', 'srv-a', JSON.stringify({ fileId: 'foto-a-1' }), ahora,
       'op-b-1', 'TEC-B', 'srv-b', JSON.stringify({ consumos: [{ lote: 'L-002', cantidad: 1 }] }), ahora],
    );

    // Fotografías / archivos locales
    await db.runAsync(
      `INSERT INTO files_local
         (file_id, inspection_id, file_type, local_path_relative, mime_type, size_bytes, sha256, upload_status, captured_at, pinned, confirmed_at)
       VALUES (?, ?, 'PHOTO', ?, 'image/jpeg', 12000, 'hash-a', 'PENDING', ?, 0, NULL),
              (?, ?, 'PHOTO', ?, 'image/jpeg', 9500, 'hash-b', 'UPLOADED', ?, 0, ?);`,
      ['foto-a-1', 'srv-a', 'evidencias/srv-a/foto-1.jpg', ahora,
       'foto-b-1', 'srv-b', 'evidencias/srv-b/foto-1.jpg', ahora, ahora],
    );

    // Cierres pendientes (v9 no tenía usuario_id NOT NULL ni cierre_previo_json)
    await db.runAsync(
      `INSERT INTO envios_servicio
         (servicio_id, usuario_id, visita_id, inspeccion_id, cierre, cierre_payload_json, intentos_cierre, actualizado_en)
       VALUES (?, NULL, 'vis-a', 'ins-a', 'PENDIENTE', ?, 0, ?),
              (?, 'TEC-B', 'vis-b', 'ins-b', 'PENDIENTE', ?, 0, ?);`,
      ['srv-a', JSON.stringify({ consumos: [{ insumoId: 'ins-1', lote: 'L-001', cantidad: 2 }] }), ahora,
       'srv-b', JSON.stringify({ consumos: [{ insumoId: 'ins-2', lote: 'L-002', cantidad: 1 }] }), ahora],
    );

    // Planos locales en v9 (sin columna usuario_id)
    await db.runAsync(
      `INSERT INTO planos_locales
         (id, proyecto_id, nombre, imagen_ruta, ancho, alto, estado, intentos, creado_en, actualizado_en)
       VALUES (?, ?, ?, ?, 1000, 800, 'PENDIENTE_CREAR', 0, ?, ?);`,
      ['plano-legacy-1', 'proy-1', 'Planta antigua', 'planos/legacy-1.jpg', ahora, ahora],
    );

    // 3. Ejecutar migración acumulada v9 → v10 → v11 → v12 → v13
    const versionFinal = await ejecutarMigraciones(db);
    expect(versionFinal).toBe(ESQUEMA_VERSION_ACTUAL);
    expect(versionFinal).toBe(13);

    // 4. Ningún dato pendiente se perdió ni se duplicó
    const borradores = await db.getAllAsync<{ servicio_id: string; usuario_id: string }>(
      'SELECT servicio_id, usuario_id FROM borradores_inspeccion ORDER BY servicio_id;',
    );
    expect(borradores).toEqual([
      { servicio_id: 'srv-a', usuario_id: 'TEC-A' },
      { servicio_id: 'srv-b', usuario_id: 'TEC-B' },
    ]);

    const ops = await db.getAllAsync<{ operation_id: string; user_id: string }>(
      'SELECT operation_id, user_id FROM sync_outbox ORDER BY operation_id;',
    );
    expect(ops).toEqual([
      { operation_id: 'op-a-1', user_id: 'TEC-A' },
      { operation_id: 'op-b-1', user_id: 'TEC-B' },
    ]);

    // 5. v10 + v11 aislaron correctamente envios_servicio y files_local sin mezclar técnicos
    const envios = await db.getAllAsync<{ servicio_id: string; usuario_id: string; cierre_previo_json: string | null }>(
      'SELECT servicio_id, usuario_id, cierre_previo_json FROM envios_servicio ORDER BY servicio_id;',
    );
    expect(envios).toEqual([
      { servicio_id: 'srv-a', usuario_id: 'TEC-A', cierre_previo_json: null },
      { servicio_id: 'srv-b', usuario_id: 'TEC-B', cierre_previo_json: null },
    ]);

    const fotos = await db.getAllAsync<{ file_id: string; usuario_id: string | null }>(
      'SELECT file_id, usuario_id FROM files_local ORDER BY file_id;',
    );
    expect(fotos).toEqual([
      { file_id: 'foto-a-1', usuario_id: 'TEC-A' },
      { file_id: 'foto-b-1', usuario_id: 'TEC-B' },
    ]);

    // 6. v13 conserva el plano legacy con usuario_id NULL y lo EXCLUYE (filtra) de cualquier técnico
    const filaLegacy = await db.getFirstAsync<{ id: string; usuario_id: string | null }>(
      'SELECT id, usuario_id FROM planos_locales WHERE id = ?;',
      ['plano-legacy-1'],
    );
    expect(filaLegacy).toEqual({ id: 'plano-legacy-1', usuario_id: null });

    const repoA = new PlanosLocalesRepository('TEC-A', db);
    const repoB = new PlanosLocalesRepository('TEC-B', db);
    expect(await repoA.obtener('plano-legacy-1')).toBeNull();
    expect(await repoB.obtener('plano-legacy-1')).toBeNull();
    expect(await repoA.listarPorProyecto('proy-1')).toEqual([]);
    expect(await repoB.listarPorProyecto('proy-1')).toEqual([]);

    // Nuevo plano creado por TEC-A solo es visible para TEC-A
    await repoA.crear({ id: 'plano-a-1', proyectoId: 'proy-1', nombre: 'Almacén A', imagenRuta: 'planos/a-1.jpg', ancho: 800, alto: 600 });
    expect((await repoA.listarPorProyecto('proy-1')).map((p) => p.id)).toEqual(['plano-a-1']);
    expect(await repoB.listarPorProyecto('proy-1')).toEqual([]);

    // 7. Limpieza local permanece desactivada con EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS=0
    const prev = process.env.EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS;
    process.env.EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS = '0';
    try {
      const borrados = await limpiarArchivosLocales('TEC-B', {
        db,
        ahora: Date.parse('2027-06-01T00:00:00.000Z'),
      });
      expect(borrados).toBe(0);
    } finally {
      if (prev === undefined) delete process.env.EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS;
      else process.env.EXPO_PUBLIC_LIMPIEZA_LOCAL_DIAS = prev;
    }
  });
});
