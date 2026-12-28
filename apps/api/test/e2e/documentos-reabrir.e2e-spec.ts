/**
 * documentos-reabrir.e2e-spec.ts
 * GAF-51 (decisión C4): solo el Administrador modifica un documento aprobado, reabriéndolo con motivo. Queda en el
 * historial y en la auditoría (valor anterior y nuevo); el PDF emitido se conserva como versión anterior con su huella y
 * la nueva aprobación emite otro. Contra la aplicación real y PostgreSQL; cola y almacenamiento en memoria.
 */
import { createHash, randomUUID } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { leerMigraciones } from '../../src/database/migrator';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { GenerarPdfDocumentoUseCase } from '../../src/documentos/application/generar-pdf-documento.usecase';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../../src/documentos/domain/ports/documento.repository';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort, PdfRendererPort } from '../../src/documentos/domain/ports/pdf.ports';
import { TRANSACCION, TransaccionPort } from '../../src/documentos/domain/ports/transaccion.port';

const MOTIVO = 'El cliente reporta un error en el lote del cebo';
/** Spec §7.7: la reapertura elige un motivo del catálogo "Motivos de modificación" (lo siembra resetDb) y lo detalla. */
const CATALOGO = 'Solicitud del cliente';
const CUERPO = { motivoCatalogo: CATALOGO, detalle: MOTIVO };
const MOTIVO_HISTORIAL = `${CATALOGO} — ${MOTIVO}`;

describe('Reabrir un documento aprobado para modificarlo (GAF-51)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let supervisor: Record<string, string>;
  let admin: Record<string, string>;
  let generar: GenerarPdfDocumentoUseCase;
  let emision = 0;
  // Cada emisión cambia (fecha de aprobación, datos corregidos): bytes y huella distintos.
  const renderer: PdfRendererPort = {
    renderizar: async (d) => Buffer.from(`%PDF-1.4\n% ${d.documento.codigo} emision ${++emision}\n`),
  };

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    generar = new GenerarPdfDocumentoUseCase(
      t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
      t.app.get<TransaccionPort>(TRANSACCION),
      t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS),
      renderer,
      t.almacen,
    );
  });

  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
    t.cola.trabajos.length = 0;
    t.cola.fallar = null;
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.REA' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.REA');
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.REA');
  });

  afterAll(async () => {
    await t.close();
  });

  async function aprobadoConPdf(): Promise<{ inspeccionId: string; documentoId: string }> {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const inspeccionId = abierta.body.id as string;
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {}, tecnico)).status).toBe(201);
    const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    const documentoId = rows[0].id as string;
    expect((await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);
    await generar.ejecutar(documentoId);
    return { inspeccionId, documentoId };
  }

  const reabrir = (id: string, cuerpo: Record<string, unknown>, quien = admin) => http.post(`/documentos/${id}/reabrir`, cuerpo, quien);

  const descargar = (ruta: string, quien = supervisor) => http.get(ruta, quien).buffer(true).parse(binario);

  it('la migración 014 es idempotente', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('014_documento_versiones_pdf.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('el Supervisor y el Técnico no pueden modificar un documento aprobado (403) y nada cambia', async () => {
    const { documentoId } = await aprobadoConPdf();
    expect((await reabrir(documentoId, CUERPO, supervisor)).status).toBe(403);
    expect((await reabrir(documentoId, CUERPO, tecnico)).status).toBe(403);
    // Tampoco por la vía de las transiciones: APROBADO solo pasa a ENVIADO.
    const observar = await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'OBSERVADO', motivo: MOTIVO }, supervisor);
    expect(observar.status).toBe(400);
    const detalle = await http.get(`/documentos/${documentoId}`, supervisor);
    expect(detalle.body.estado).toBe('APROBADO');
    expect(detalle.body.versionesPdf).toEqual([]);
  });

  it('el Administrador sin motivo del catálogo (o con uno que no está en él) recibe 400 nombrando el motivo, y nada cambia', async () => {
    const { documentoId, inspeccionId } = await aprobadoConPdf();
    for (const cuerpo of [{}, { motivoCatalogo: '' }, { motivo: MOTIVO }, { motivoCatalogo: 'Motivo que no está en el catálogo', detalle: MOTIVO }]) {
      const res = await reabrir(documentoId, cuerpo);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toContain('motivo');
    }
    expect((await http.get(`/documentos/${documentoId}`, admin)).body.estado).toBe('APROBADO');
    expect((await t.db.query('SELECT estado FROM inspecciones WHERE id = $1', [inspeccionId])).rows[0].estado).toBe('CERRADO');
  });

  it('un documento que aún no está aprobado no se reabre (409)', async () => {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    await http.post(`/operaciones/inspecciones/${abierta.body.id}/cerrar`, {}, tecnico);
    const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [abierta.body.id]);
    expect((await reabrir(rows[0].id, CUERPO)).status).toBe(409);
  });

  it('reabrir: auditoría con valor anterior y nuevo, transición con motivo, PDF anterior conservado y el técnico ve la observación', async () => {
    const { documentoId, inspeccionId } = await aprobadoConPdf();
    const antes = await http.get(`/documentos/${documentoId}`, admin);
    const v1 = await descargar(`/documentos/${documentoId}/pdf`);
    const sha1 = createHash('sha256').update(v1.body as Buffer).digest('hex');
    expect(antes.body.pdf).toMatchObject({ estado: 'GENERADO', sha256: sha1, version: 1 });
    const { rows: claves } = await t.db.query('SELECT pdf_storage_key FROM documentos WHERE id = $1', [documentoId]);
    const clave1 = claves[0].pdf_storage_key as string;

    const res = await reabrir(documentoId, { motivoCatalogo: `  ${CATALOGO} `, detalle: `  ${MOTIVO}  ` });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: documentoId, estado: 'OBSERVADO', versionPdf: 2 });
    const detalle = await http.get(`/documentos/${documentoId}`, admin);
    expect(detalle.body).toMatchObject({ estado: 'OBSERVADO', codigo: antes.body.codigo, numeroCorrelativo: antes.body.numeroCorrelativo });
    expect(detalle.body.pdf).toEqual({ estado: null, generadoAt: null, error: null, sha256: null, version: 2 });
    expect(detalle.body.transiciones.at(-1)).toMatchObject({
      estadoAnterior: 'APROBADO',
      estadoNuevo: 'OBSERVADO',
      motivo: MOTIVO_HISTORIAL,
      actorUsuario: 'ADM.REA',
      actorRol: 'ADMINISTRADOR',
    });
    expect(detalle.body.versionesPdf).toEqual([
      {
        version: 1,
        sha256: sha1,
        generadoAt: antes.body.pdf.generadoAt,
        aprobadoPor: { usuario: 'SUP.REA', rol: 'SUPERVISOR' },
        reemplazadoPor: { usuario: 'ADM.REA', rol: 'ADMINISTRADOR' },
        motivo: MOTIVO_HISTORIAL,
        reemplazadoAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      },
    ]);

    const { rows: eventos } = await t.db.query(
      `SELECT actor_usuario, actor_rol, payload_anterior, payload_nuevo, detalles FROM auditoria_eventos
       WHERE entidad_id = $1 AND accion = 'REABRIR_PARA_MODIFICAR'`,
      [documentoId],
    );
    expect(eventos).toEqual([
      {
        actor_usuario: 'ADM.REA',
        actor_rol: 'ADMINISTRADOR',
        payload_anterior: { estado: 'APROBADO', pdfEstado: 'GENERADO', pdfVersion: 1, pdfSha256: sha1, pdfStorageKey: clave1 },
        payload_nuevo: { estado: 'OBSERVADO', pdfEstado: null, pdfVersion: 2, pdfSha256: null, pdfStorageKey: null },
        detalles: { motivo: MOTIVO_HISTORIAL, motivoCatalogo: CATALOGO, detalle: MOTIVO },
      },
    ]);
    const { rows: transiciones } = await t.db.query(
      `SELECT motivo, motivo_catalogo FROM documentos_transiciones WHERE documento_id = $1 AND estado_nuevo = 'OBSERVADO'`,
      [documentoId],
    );
    expect(transiciones).toEqual([{ motivo: MOTIVO_HISTORIAL, motivo_catalogo: CATALOGO }]);

    // El técnico recibe la inspección de vuelta con el motivo.
    const inspeccion = await http.get(`/operaciones/inspecciones/${inspeccionId}`, tecnico);
    expect(inspeccion.body).toMatchObject({
      estado: 'OBSERVADO',
      observacion: { motivo: MOTIVO_HISTORIAL, autor: { usuario: 'ADM.REA', rol: 'ADMINISTRADOR' }, documentoId },
    });

    // El PDF anterior sigue descargable, con los mismos bytes, y su descarga queda auditada.
    const anterior = await descargar(`/documentos/${documentoId}/pdf/versiones/1`);
    expect(anterior.status).toBe(200);
    expect((anterior.body as Buffer).equals(v1.body as Buffer)).toBe(true);
    const { rows: descargas } = await t.db.query(
      `SELECT payload_nuevo FROM auditoria_eventos WHERE entidad_id = $1 AND accion = 'DESCARGAR_PDF_VERSION'`,
      [documentoId],
    );
    expect(descargas).toEqual([{ payload_nuevo: { codigo: antes.body.codigo, version: 1, sha256: sha1 } }]);
    // El PDF vigente ya no está emitido.
    expect((await http.get(`/documentos/${documentoId}/pdf`, supervisor)).status).toBe(409);
  });

  it('re-cierre y nueva aprobación: otro PDF con otra huella y otra clave; el anterior sigue listado y descargable', async () => {
    const { documentoId, inspeccionId } = await aprobadoConPdf();
    const v1 = await descargar(`/documentos/${documentoId}/pdf`);
    const sha1 = createHash('sha256').update(v1.body as Buffer).digest('hex');
    expect((await reabrir(documentoId, CUERPO)).status).toBe(201);

    const recierre = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { equiposIds: [esc.equipoId] }, tecnico);
    expect(recierre.status).toBe(201);
    expect((await http.get(`/documentos/${documentoId}`, supervisor)).body.estado).toBe('ENVIADO_A_REVISION');
    expect((await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);
    await generar.ejecutar(documentoId);

    const v2 = await descargar(`/documentos/${documentoId}/pdf`);
    expect(v2.status).toBe(200);
    const sha2 = createHash('sha256').update(v2.body as Buffer).digest('hex');
    expect(sha2).not.toBe(sha1);
    const detalle = await http.get(`/documentos/${documentoId}`, supervisor);
    expect(detalle.body.pdf).toMatchObject({ estado: 'GENERADO', sha256: sha2, version: 2 });
    expect(detalle.body.versionesPdf.map((v: { version: number; sha256: string }) => [v.version, v.sha256])).toEqual([[1, sha1]]);
    const { rows } = await t.db.query('SELECT pdf_storage_key FROM documentos WHERE id = $1', [documentoId]);
    expect(rows[0].pdf_storage_key).toMatch(/-v2\.pdf$/);
    const anterior = await descargar(`/documentos/${documentoId}/pdf/versiones/1`, admin);
    expect((anterior.body as Buffer).equals(v1.body as Buffer)).toBe(true);
    expect((await http.get(`/documentos/${documentoId}/pdf/versiones/2`, supervisor)).status).toBe(404);
    // Un solo documento, con el mismo número.
    expect((await t.db.query('SELECT count(*)::int AS n FROM documentos WHERE inspeccion_id = $1', [inspeccionId])).rows[0].n).toBe(1);
  });

  it('reaprobar desde la web cierra la inspección observada y deja el cierre en la bitácora de la inspección', async () => {
    const { documentoId, inspeccionId } = await aprobadoConPdf();
    expect((await reabrir(documentoId, CUERPO)).status).toBe(201);
    expect((await t.db.query('SELECT estado FROM inspecciones WHERE id = $1', [inspeccionId])).rows[0].estado).toBe('OBSERVADO');

    expect((await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);

    expect((await t.db.query('SELECT estado FROM inspecciones WHERE id = $1', [inspeccionId])).rows[0].estado).toBe('CERRADO');
    const { rows: [supervisorPersonal] } = await t.db.query(`SELECT id FROM personal WHERE usuario = 'SUP.REA'`);
    const { rows } = await t.db.query(
      `SELECT actor_id, payload_anterior, payload_nuevo FROM inspecciones_auditoria
        WHERE inspeccion_id = $1 AND accion = 'CIERRE' AND payload_nuevo->>'origen' = 'WEB'`,
      [inspeccionId],
    );
    expect(rows).toEqual([{
      actor_id: supervisorPersonal.id,
      payload_anterior: { estado: 'OBSERVADO' },
      payload_nuevo: { estado: 'CERRADO', origen: 'WEB', documentoId, detalle: 'Cerrada al aprobar el informe desde la web' },
    }]);
  });

  describe('informe observado antes de su primera aprobación', () => {
    async function observadoSinNumero(): Promise<{ inspeccionId: string; documentoId: string }> {
      const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
      const inspeccionId = abierta.body.id as string;
      expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {}, tecnico)).status).toBe(201);
      const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
      const documentoId = rows[0].id as string;
      expect((await transicion(documentoId, { nuevoEstado: 'OBSERVADO', motivo: MOTIVO })).status).toBe(201);
      return { inspeccionId, documentoId };
    }
    const transicion = (id: string, cuerpo: Record<string, unknown>, quien = supervisor) => http.post(`/documentos/${id}/transicion`, cuerpo, quien);
    const estadoInspeccion = async (id: string) => (await t.db.query('SELECT estado FROM inspecciones WHERE id = $1', [id])).rows[0].estado;
    const cierresWeb = async (id: string) =>
      (await t.db.query(
        `SELECT payload_nuevo FROM inspecciones_auditoria WHERE inspeccion_id = $1 AND accion = 'CIERRE' AND payload_nuevo->>'origen' = 'WEB'`,
        [id],
      )).rows;

    it('el Supervisor lo aprueba desde la web: número en la misma transacción, inspección cerrada y con su bitácora', async () => {
      const { inspeccionId, documentoId } = await observadoSinNumero();
      expect((await transicion(documentoId, { nuevoEstado: 'APROBADO' }, tecnico)).status).toBe(403);

      expect((await transicion(documentoId, { nuevoEstado: 'APROBADO' })).status).toBe(201);

      const detalle = (await http.get(`/documentos/${documentoId}`, supervisor)).body;
      expect(detalle).toMatchObject({ estado: 'APROBADO', numeroCorrelativo: 1, codigo: expect.stringMatching(/^INFORME-.+-001-\d{4}$/) });
      expect(await estadoInspeccion(inspeccionId)).toBe('CERRADO');
      expect(await cierresWeb(inspeccionId)).toHaveLength(1);
      await generar.ejecutar(documentoId);
      expect((await reabrir(documentoId, CUERPO)).status).toBe(201);
    });

    it('si la aprobación se rechaza (firma pendiente), no consume número y todo sigue observado', async () => {
      const { inspeccionId, documentoId } = await observadoSinNumero();
      await t.db.query(
        `INSERT INTO inspecciones_evidencias (id, inspeccion_id, tipo, storage_key, sha256, size_bytes, mime_type, capturada_en, operation_id)
         VALUES ($1, $2, 'SIGNATURE', $3, $4, 100, 'image/png', now(), $5)`,
        [randomUUID(), inspeccionId, `inspections/${inspeccionId}/signatures/${randomUUID()}.png`, 'a'.repeat(64), randomUUID()],
      );
      const res = await transicion(documentoId, { nuevoEstado: 'APROBADO' });
      expect(res.status).toBe(409);
      const { rows } = await t.db.query('SELECT estado, numero_correlativo FROM documentos WHERE id = $1', [documentoId]);
      expect(rows).toEqual([{ estado: 'OBSERVADO', numero_correlativo: null }]);
      expect(await estadoInspeccion(inspeccionId)).toBe('OBSERVADO');
      const { rows: consumidos } = await t.db.query('SELECT 1 FROM correlativos WHERE cliente_id = $1 AND ultimo_numero > 0', [esc.clienteId]);
      expect(consumidos).toEqual([]);
    });

    it('OBSERVADO → ENVIADO_A_REVISION → APROBADO deja la inspección cerrada y después se puede reabrir', async () => {
      const { inspeccionId, documentoId } = await observadoSinNumero();
      expect((await transicion(documentoId, { nuevoEstado: 'ENVIADO_A_REVISION' })).status).toBe(201);
      expect((await transicion(documentoId, { nuevoEstado: 'APROBADO' })).status).toBe(201);
      expect(await estadoInspeccion(inspeccionId)).toBe('CERRADO');
      expect(await cierresWeb(inspeccionId)).toHaveLength(1);
      await generar.ejecutar(documentoId);
      expect((await reabrir(documentoId, CUERPO)).status).toBe(201);
      expect(await estadoInspeccion(inspeccionId)).toBe('OBSERVADO');
    });

    it('el cierre del técnico que llega tarde, tras aprobar en la web, recibe 409 y no cambia el informe aprobado', async () => {
      const { inspeccionId, documentoId } = await observadoSinNumero();
      expect((await transicion(documentoId, { nuevoEstado: 'APROBADO' })).status).toBe(201);
      const antes = (await http.get(`/documentos/${documentoId}`, supervisor)).body;

      const tarde = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { equiposIds: [esc.equipoId] }, tecnico);

      expect(tarde.status).toBe(409);
      expect(tarde.body).toMatchObject({ codigo: 'INSPECCION_CERRADA' });
      const despues = (await http.get(`/documentos/${documentoId}`, supervisor)).body;
      expect(despues).toMatchObject({ estado: 'APROBADO', codigo: antes.codigo });
      expect(despues.transiciones).toEqual(antes.transiciones);
      const { rows } = await t.db.query('SELECT snapshot_catalogos FROM inspecciones WHERE id = $1', [inspeccionId]);
      expect(rows[0].snapshot_catalogos.equipos).toEqual([]);
    });
  });

  it('también se reabre un documento ya enviado al cliente', async () => {
    const { documentoId } = await aprobadoConPdf();
    expect((await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'ENVIADO' }, supervisor)).status).toBe(201);
    const res = await reabrir(documentoId, CUERPO);
    expect(res.status).toBe(201);
    const detalle = await http.get(`/documentos/${documentoId}`, admin);
    expect(detalle.body.transiciones.at(-1)).toMatchObject({ estadoAnterior: 'ENVIADO', estadoNuevo: 'OBSERVADO' });
  });

  it('la base no deja liberar un PDF emitido que no esté archivado, ni tocar una versión archivada', async () => {
    const { documentoId } = await aprobadoConPdf();
    await expect(
      t.db.query(`UPDATE documentos SET pdf_estado = NULL, pdf_sha256 = NULL, pdf_storage_key = NULL, pdf_version = 2 WHERE id = $1`, [documentoId]),
    ).rejects.toThrow(/inmutable/);
    expect((await reabrir(documentoId, CUERPO)).status).toBe(201);
    await expect(t.db.query(`UPDATE documentos_versiones_pdf SET sha256 = $2 WHERE documento_id = $1`, [documentoId, 'f'.repeat(64)])).rejects.toThrow(
      /no se modifican ni se borran/,
    );
    await expect(t.db.query(`DELETE FROM documentos_versiones_pdf WHERE documento_id = $1`, [documentoId])).rejects.toThrow(/no se modifican ni se borran/);
  });
});

function binario(res: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void): void {
  const partes: Buffer[] = [];
  res.on('data', (p: Buffer) => partes.push(p));
  res.on('end', () => cb(null, Buffer.concat(partes)));
}
