import { Pool } from 'pg';
import { leerMigraciones } from '../../src/database/migrator';
import { TEST_DATABASE_URL } from '../support/config';
import { createTestApp, TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { api, crearEscenario } from '../support/fixtures';

const ANTES = '2026-01-01T00:00:00.000Z';

describe('updated_at de los registros de Mantenimiento (H-002) y de las inspecciones (H-029)', () => {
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

  it('la fecha de una inspección cambia al cerrarla y respeta la que escriben los demás casos (H-029)', async () => {
    await db.query(
      `INSERT INTO inspecciones (servicio_id, codigo_inspeccion, fecha_ejecucion, updated_at)
       SELECT id, 'INSP-FECHA', '2026-01-01', $1 FROM servicios_contratados LIMIT 1`,
      [ANTES],
    );
    await db.query(`UPDATE inspecciones SET estado = estado`);
    expect(await fecha('inspecciones')).toBe(ANTES);
    await db.query(`UPDATE inspecciones SET estado = 'CERRADO'`);
    expect(Date.parse(await fecha('inspecciones'))).toBeGreaterThan(Date.now() - 60_000);
    await db.query(`UPDATE inspecciones SET version_sync = version_sync + 1, updated_at = $1`, [ANTES]);
    expect(await fecha('inspecciones')).toBe(ANTES);
  });

  it('las migraciones 045 y 046 se pueden reaplicar, revertir en orden y volver a aplicar', async () => {
    const pasos = async (direccion: 'up' | 'down') =>
      (await leerMigraciones(direccion)).filter((m) => /^04[56]_/.test(m.nombre)).sort((a, b) => a.nombre.localeCompare(b.nombre));
    const subir = await pasos('up');
    const bajar = (await pasos('down')).reverse();
    const disparadores = async () =>
      Number((await db.query(`SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'trg_%_updated_at'`)).rows[0].count);
    const conInspecciones = filas.length + 1;

    for (const paso of [...subir, ...subir]) await db.query(paso.sql);
    expect(await disparadores()).toBe(conInspecciones);
    for (const paso of [...bajar, ...bajar]) await db.query(paso.sql);
    expect(await disparadores()).toBe(0);
    for (const paso of subir) await db.query(paso.sql);
    expect(await disparadores()).toBe(conInspecciones);
  });
});
