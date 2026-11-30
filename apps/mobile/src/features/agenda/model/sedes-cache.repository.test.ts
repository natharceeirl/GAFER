import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { SedesCacheRepository } from './sedes-cache.repository';
import { crearSedesDePrueba } from './agenda.fixtures';

describe('SedesCacheRepository (GAF-113)', () => {
  let repo: SedesCacheRepository;
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
    repo = new SedesCacheRepository();
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('guarda la última lista de sedes y la devuelve; guardar de nuevo la reemplaza', async () => {
    expect(await repo.obtener()).toBeNull();
    await repo.guardar(crearSedesDePrueba());
    expect((await repo.obtener())?.sedes).toHaveLength(3);
    await repo.guardar({ sedes: [] });
    expect((await repo.obtener())?.sedes).toEqual([]);
  });

  it('un registro dañado o que ya no cumple el contrato se trata como ausente', async () => {
    const db = obtenerBaseDeDatos();
    await db.runAsync("INSERT INTO sedes_cache VALUES ('sedes-activas', ?, 'x')", ['{roto']);
    expect(await repo.obtener()).toBeNull();
    await db.runAsync("UPDATE sedes_cache SET payload_json = ?", [JSON.stringify({ sedes: [{ x: 1 }] })]);
    expect(await repo.obtener()).toBeNull();
  });
});
