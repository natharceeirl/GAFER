import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { inicializarBaseDeDatos, cerrarBaseDeDatos, obtenerBaseDeDatos } from '../../../shared/db/sqlite';
import { SedesCacheRepository, UltimaVisitaCacheRepository } from './sedes-cache.repository';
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

describe('UltimaVisitaCacheRepository (§8.2)', () => {
  beforeEach(async () => {
    await cerrarBaseDeDatos();
    await inicializarBaseDeDatos();
  });
  afterEach(async () => {
    await cerrarBaseDeDatos();
  });

  it('guarda la última visita por servicio sin pisar la lista de sedes ni otros servicios', async () => {
    const repo = new UltimaVisitaCacheRepository();
    await new SedesCacheRepository().guardar(crearSedesDePrueba());
    await repo.guardar('srv-1', { fecha: '2026-11-03', metodos: ['Cebado'], equipos: [] });
    await repo.guardar('srv-2', null);

    expect(await repo.obtener('srv-1')).toEqual({ fecha: '2026-11-03', metodos: ['Cebado'], equipos: [] });
    expect(await repo.obtener('srv-2')).toBeNull();
    expect(await repo.obtener('srv-3')).toBeNull();
    expect((await new SedesCacheRepository().obtener())?.sedes).toHaveLength(3);
  });
});
