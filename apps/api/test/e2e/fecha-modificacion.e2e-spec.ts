import { Pool } from 'pg';
import { leerMigraciones } from '../../src/database/migrator';
import { TEST_DATABASE_URL } from '../support/config';
import { createTestApp, TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { api, crearEscenario } from '../support/fixtures';

const ANTES = '2026-01-01T00:00:00.000Z';

describe('updated_at de los registros de Mantenimiento (H-002)', () => {
  let t: TestApp;
  let db: Pool;
  let filas: Array<[tabla: string, columna: string]>;

  beforeAll(async () => {
    t = await createTestApp();
    db = new Pool({ connectionString: TEST_DATABASE_URL });
    await resetDb(db);
    await crearEscenario(api(t.baseUrl));
    filas = [
      ['clientes', 'razon_social'],
      ['proyectos', 'nombre'],
      ['servicios_contratados', 'frecuencia'],
      ['insumos', 'nombre_comercial'],
      ['equipos', 'nombre'],
      ['personal', 'nombres'],
    ];
  });

  afterAll(async () => {
    await db.end();
    await t.close();
  });

  const fecha = async (tabla: string): Promise<string> =>
    (await db.query(`SELECT updated_at FROM ${tabla} ORDER BY id LIMIT 1`)).rows[0].updated_at.toISOString();

  it('cambia al editar, no cambia si no hubo cambios y respeta la fecha que se escribe a propósito', async () => {
    for (const [tabla, columna] of filas) {
      await db.query(`UPDATE ${tabla} SET updated_at = $1`, [ANTES]);
      expect([tabla, await fecha(tabla)]).toEqual([tabla, ANTES]);

      await db.query(`UPDATE ${tabla} SET ${columna} = ${columna}`);
      expect([tabla, await fecha(tabla)]).toEqual([tabla, ANTES]);

      await db.query(`UPDATE ${tabla} SET created_at = created_at - INTERVAL '1 day'`);
      expect(Date.parse(await fecha(tabla))).toBeGreaterThan(Date.now() - 60_000);
    }
  });

  it('la migración 045 se puede reaplicar, revertir y volver a aplicar', async () => {
    const [subir] = (await leerMigraciones('up')).filter((m) => m.nombre.startsWith('045_'));
    const [bajar] = (await leerMigraciones('down')).filter((m) => m.nombre.startsWith('045_'));
    const disparadores = async () =>
      Number((await db.query(`SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'trg_%_updated_at'`)).rows[0].count);

    for (const paso of [subir, subir]) await db.query(paso.sql);
    expect(await disparadores()).toBe(filas.length);
    for (const paso of [bajar, bajar]) await db.query(paso.sql);
    expect(await disparadores()).toBe(0);
    await db.query(subir.sql);
    expect(await disparadores()).toBe(filas.length);
  });
});
