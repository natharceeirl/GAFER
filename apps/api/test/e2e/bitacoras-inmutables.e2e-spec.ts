/**
 * bitacoras-inmutables.e2e-spec.ts
 * Spec §8.4: "el log no puede ser modificado ni eliminado por ningún usuario". La base rechaza UPDATE y DELETE sobre
 * la bitácora de inspecciones y sobre el historial de transiciones de documentos (migración 030).
 *
 * Historial de versiones
 *   v1.0  2026-12-25  ihuayhuam  Creación del archivo.
 */
import { createTestApp, TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario } from '../support/fixtures';

describe('Bitácoras de solo inserción (spec §8.4, migración 030)', () => {
  let t: TestApp;
  let http: Api;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
  });

  afterAll(async () => {
    await t.close();
  });

  it('rechaza UPDATE y DELETE sobre inspecciones_auditoria, también por borrado en cascada de la inspección', async () => {
    const esc = await crearEscenario(http);
    const insp = await t.db.query(
      `INSERT INTO inspecciones (servicio_id, codigo_inspeccion, estado, fecha_ejecucion, tecnicos_participantes)
       VALUES ($1, 'INS-LOG-001', 'BORRADOR', '2026-12-01', '[]'::jsonb) RETURNING id`,
      [esc.servicioId],
    );
    const inspeccionId: string = insp.rows[0].id;
    const fila = await t.db.query(
      `INSERT INTO inspecciones_auditoria (inspeccion_id, actor_id, accion, payload_nuevo)
       VALUES ($1, $2, 'REGISTRO_ESTACION', '{"original": true}'::jsonb) RETURNING id`,
      [inspeccionId, esc.tecnicoId],
    );
    const id = fila.rows[0].id;

    await expect(
      t.db.query(`UPDATE inspecciones_auditoria SET payload_nuevo = '{"original": false}'::jsonb WHERE id = $1`, [id]),
    ).rejects.toThrow(/no se modifica ni se borra/);
    await expect(t.db.query('DELETE FROM inspecciones_auditoria WHERE id = $1', [id])).rejects.toThrow(/no se modifica ni se borra/);
    await expect(t.db.query('DELETE FROM inspecciones WHERE id = $1', [inspeccionId])).rejects.toThrow(/no se modifica ni se borra/);

    const leida = await t.db.query('SELECT payload_nuevo FROM inspecciones_auditoria WHERE id = $1', [id]);
    expect(leida.rows[0].payload_nuevo).toEqual({ original: true });
  });

  it('rechaza UPDATE y DELETE sobre documentos_transiciones, pero permite seguir insertando', async () => {
    const esc = await crearEscenario(http);
    const doc = await t.db.query(
      `INSERT INTO documentos (cliente_id, proyecto_id, tipo, estado) VALUES ($1, $2, 'INFORME', 'BORRADOR') RETURNING id`,
      [esc.clienteId, esc.proyectoId],
    );
    const documentoId: string = doc.rows[0].id;
    const fila = await t.db.query(
      `INSERT INTO documentos_transiciones (documento_id, estado_anterior, estado_nuevo) VALUES ($1, 'BORRADOR', 'CERRADO') RETURNING id`,
      [documentoId],
    );
    const id = fila.rows[0].id;

    await expect(t.db.query(`UPDATE documentos_transiciones SET estado_nuevo = 'APROBADO' WHERE id = $1`, [id])).rejects.toThrow(
      /no se modifica ni se borra/,
    );
    await expect(t.db.query('DELETE FROM documentos_transiciones WHERE id = $1', [id])).rejects.toThrow(/no se modifica ni se borra/);
    await expect(
      t.db.query(`INSERT INTO documentos_transiciones (documento_id, estado_anterior, estado_nuevo) VALUES ($1, 'CERRADO', 'ENVIADO_A_REVISION')`, [
        documentoId,
      ]),
    ).resolves.toBeDefined();

    const total = await t.db.query('SELECT count(*)::int AS n FROM documentos_transiciones WHERE documento_id = $1', [documentoId]);
    expect(total.rows[0].n).toBe(2);
  });
});
