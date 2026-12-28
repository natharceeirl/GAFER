/**
 * documentos-observar-enviar.e2e-spec.ts
 * GAF-48: observar un documento exige motivo y, si sale de una inspección, la devuelve al técnico (OBSERVADO) para que
 * la corrija y la vuelva a cerrar; el mismo documento vuelve a la cola. GAF-52: marcar como enviado al cliente y
 * auditar cada descarga del PDF. Contra la aplicación real y PostgreSQL; cola y almacenamiento en memoria.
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

const MOTIVO = 'Falta la foto de la estación 12 y el lote del cebo';

describe('Observar, reenviar y enviar documentos (GAF-48, GAF-52)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let supervisor: Record<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
    t.cola.trabajos.length = 0;
    t.cola.fallar = null;
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.OBS' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.OBS');
  });

  afterAll(async () => {
    await t.close();
  });

  async function inspeccionCerradaConInforme(): Promise<{ inspeccionId: string; documentoId: string }> {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const inspeccionId = abierta.body.id as string;
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {}, tecnico)).status).toBe(201);
    const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    return { inspeccionId, documentoId: rows[0].id };
  }

  const observar = (id: string, cuerpo: Record<string, unknown>, quien = supervisor) =>
    http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'OBSERVADO', ...cuerpo }, quien);

  function operacionFoto(inspeccionId: string) {
    const fileId = randomUUID();
    return {
      operationId: randomUUID(),
      tipo: 'REGISTRO_ARCHIVO',
      agregadoId: inspeccionId,
      actorId: esc.tecnicoId,
      clienteTimestamp: new Date().toISOString(),
      payload: {
        fileId,
        fileType: 'PHOTO',
        localPathRelative: `inspections/INS_${inspeccionId}/photos/PH_${fileId}.jpg`,
        sha256: 'd'.repeat(64),
        sizeBytes: 120,
        mimeType: 'image/jpeg',
        pinned: false,
        capturedAt: new Date().toISOString(),
      },
    };
  }

  const sincronizar = (inspeccionId: string) =>
    http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [operacionFoto(inspeccionId)] }, tecnico);

  async function documentosDe(inspeccionId: string) {
    const { rows } = await t.db.query('SELECT id, codigo, numero_correlativo, estado FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    return rows;
  }

  const estadoInspeccion = async (id: string) =>
    (await t.db.query('SELECT estado, version_sync, tecnicos_participantes FROM inspecciones WHERE id = $1', [id])).rows[0];

  it('la migración 013 es idempotente', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('013_inspeccion_observada_editable.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  describe('GAF-48: observar exige motivo', () => {
    it('observar sin motivo (o con uno muy corto) responde 400 nombrando el campo, y nada cambia', async () => {
      const { inspeccionId, documentoId } = await inspeccionCerradaConInforme();

      for (const cuerpo of [{}, { motivo: '' }, { motivo: '   corto   ' }]) {
        const res = await observar(documentoId, cuerpo);
        expect(res.status).toBe(400);
        expect(JSON.stringify(res.body)).toContain('motivo');
      }

      expect((await documentosDe(inspeccionId))[0].estado).toBe('ENVIADO_A_REVISION');
      expect((await estadoInspeccion(inspeccionId)).estado).toBe('CERRADO');
    });

    it('el Técnico Operador no puede observar (403)', async () => {
      const { documentoId } = await inspeccionCerradaConInforme();
      expect((await observar(documentoId, { motivo: MOTIVO }, tecnico)).status).toBe(403);
    });

    it('un documento sin inspección se observa igual (Administrador), con el motivo en historial y auditoría', async () => {
      const admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.OBS');
      const creado = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'REPORTE' }, admin);
      const id = creado.body.id as string;
      for (const nuevoEstado of ['CERRADO', 'ENVIADO_A_REVISION']) {
        expect((await http.post(`/documentos/${id}/transicion`, { nuevoEstado }, admin)).status).toBe(201);
      }

      const res = await observar(id, { motivo: MOTIVO }, admin);

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ id, estado: 'OBSERVADO', codigo: null, numeroCorrelativo: null });
      const detalle = await http.get(`/documentos/${id}`, admin);
      expect(detalle.body.transiciones.at(-1)).toMatchObject({ estadoNuevo: 'OBSERVADO', motivo: MOTIVO, actorUsuario: 'ADM.OBS' });
      const eventos = await t.db.query(`SELECT detalles FROM auditoria_eventos WHERE entidad_id = $1 AND accion = 'TRANSICION' ORDER BY created_at`, [id]);
      expect(eventos.rows.at(-1).detalles).toEqual({ motivo: MOTIVO });
    });
  });

  describe('GAF-48: devolución al técnico', () => {
    it('observar el informe reabre la inspección (OBSERVADO) conservando participantes, y la sincronización vuelve a aceptarse', async () => {
      const { inspeccionId, documentoId } = await inspeccionCerradaConInforme();
      const antes = await estadoInspeccion(inspeccionId);
      expect((await sincronizar(inspeccionId)).status).toBe(409);

      const res = await observar(documentoId, { motivo: MOTIVO });

      expect(res.status).toBe(201);
      expect(res.body.estado).toBe('OBSERVADO');
      const despues = await estadoInspeccion(inspeccionId);
      expect(despues.estado).toBe('OBSERVADO');
      expect(despues.version_sync).toBe(antes.version_sync + 1);
      expect(despues.tecnicos_participantes).toEqual(antes.tecnicos_participantes);
      expect(despues.tecnicos_participantes.map((p: { id: string }) => p.id)).toEqual([esc.tecnicoId]);
      const lote = await sincronizar(inspeccionId);
      expect(lote.status).toBe(201);
      expect(lote.body.procesadas).toHaveLength(1);
      const { rows } = await t.db.query('SELECT count(*)::int AS n FROM inspecciones_evidencias WHERE inspeccion_id = $1', [inspeccionId]);
      expect(rows[0].n).toBe(1);
    });

    it('el técnico ve el motivo en su inspección y en mis-servicios', async () => {
      const { inspeccionId, documentoId } = await inspeccionCerradaConInforme();
      await observar(documentoId, { motivo: MOTIVO });
      const observacion = {
        motivo: MOTIVO,
        fecha: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        autor: { usuario: 'SUP.OBS', rol: 'SUPERVISOR' },
        documentoId,
        // El informe observado aún no se aprobó: no tiene número (spec §2).
        documentoCodigo: null,
      };

      const inspeccion = await http.get(`/operaciones/inspecciones/${inspeccionId}`, tecnico);
      expect(inspeccion.status).toBe(200);
      expect(inspeccion.body).toMatchObject({ estado: 'OBSERVADO', observacion });

      const mis = await http.get('/operaciones/inspecciones/mis-servicios', tecnico);
      expect(mis.status).toBe(200);
      expect(mis.body).toEqual([expect.objectContaining({ id: inspeccionId, estado: 'OBSERVADO', observacion, puedeSolicitarCorreccion: false })]);
    });

    it('volver a cerrar devuelve el MISMO documento a la cola: mismo número, un solo documento, historial completo', async () => {
      const { inspeccionId, documentoId } = await inspeccionCerradaConInforme();
      const [original] = await documentosDe(inspeccionId);
      await observar(documentoId, { motivo: MOTIVO });
      expect((await sincronizar(inspeccionId)).status).toBe(201);

      const recierre = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { equiposIds: [esc.equipoId] }, tecnico);

      expect(recierre.status).toBe(201);
      expect(recierre.body.estado).toBe('CERRADO');
      expect(recierre.body.snapshotCatalogos.equipos).toHaveLength(1);
      expect(await documentosDe(inspeccionId)).toEqual([{ ...original, estado: 'ENVIADO_A_REVISION' }]);
      // Ni la observación ni el reenvío consumen número: se asigna al aprobar (spec §2).
      const { rows } = await t.db.query('SELECT ultimo_numero FROM correlativos WHERE cliente_id = $1 AND tipo = $2', [esc.clienteId, 'INFORME']);
      expect(rows).toEqual([]);
      const cola = await http.get('/documentos?estado=ENVIADO_A_REVISION', supervisor);
      expect(cola.body.map((d: { id: string }) => d.id)).toEqual([documentoId]);
      const detalle = await http.get(`/documentos/${documentoId}`, supervisor);
      expect(detalle.body.transiciones.map((x: { estadoNuevo: string; actorUsuario: string }) => [x.estadoNuevo, x.actorUsuario])).toEqual([
        ['BORRADOR', 'TEC.OBS'],
        ['CERRADO', 'TEC.OBS'],
        ['ENVIADO_A_REVISION', 'TEC.OBS'],
        ['OBSERVADO', 'SUP.OBS'],
        ['ENVIADO_A_REVISION', 'TEC.OBS'],
      ]);
      // Ya reenviada: cerrada otra vez, sin observación vigente y sin aceptar sincronizaciones.
      expect((await http.get(`/operaciones/inspecciones/${inspeccionId}`, tecnico)).body).toMatchObject({ estado: 'CERRADO', observacion: null });
      expect((await sincronizar(inspeccionId)).status).toBe(409);
    });

    it('si el documento vuelve a revisión sin que el técnico cierre, se puede observar otra vez', async () => {
      const { inspeccionId, documentoId } = await inspeccionCerradaConInforme();
      await observar(documentoId, { motivo: MOTIVO });
      const reenvio = await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'ENVIADO_A_REVISION' }, supervisor);
      expect(reenvio.status).toBe(201);

      const segunda = await observar(documentoId, { motivo: 'Falta la foto de la estación 3' });

      expect(segunda.status).toBe(201);
      expect(segunda.body.estado).toBe('OBSERVADO');
      const inspeccion = await http.get(`/operaciones/inspecciones/${inspeccionId}`, tecnico);
      expect(inspeccion.body).toMatchObject({ estado: 'OBSERVADO', observacion: expect.objectContaining({ motivo: 'Falta la foto de la estación 3' }) });
    });

    it('un tercer cierre (ya reenviada) responde 409 y no toca el documento', async () => {
      const { inspeccionId, documentoId } = await inspeccionCerradaConInforme();
      await observar(documentoId, { motivo: MOTIVO });
      expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {}, tecnico)).status).toBe(201);
      expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {}, tecnico)).status).toBe(409);
      expect(await documentosDe(inspeccionId)).toHaveLength(1);
    });

    it('la base sigue sin permitir corregir el snapshot de una inspección CERRADA, pero sí de una OBSERVADA', async () => {
      const { inspeccionId, documentoId } = await inspeccionCerradaConInforme();
      await expect(t.db.query(`UPDATE inspecciones SET snapshot_catalogos = '{"x":1}' WHERE id = $1`, [inspeccionId])).rejects.toThrow(/inmutable/);
      await observar(documentoId, { motivo: MOTIVO });
      await t.db.query(`UPDATE inspecciones SET snapshot_catalogos = '{"x":1}' WHERE id = $1`, [inspeccionId]);
      await expect(t.db.query(`UPDATE inspecciones SET estado = 'BORRADOR' WHERE id = $1`, [inspeccionId])).rejects.toThrow(/BORRADOR/);
    });
  });

  describe('GAF-52: envío al cliente y auditoría de descargas', () => {
    let generar: GenerarPdfDocumentoUseCase;
    const renderer: PdfRendererPort = { renderizar: async (d) => Buffer.from(`%PDF-1.4\n% ${d.documento.codigo}\n`) };

    beforeAll(() => {
      generar = new GenerarPdfDocumentoUseCase(
        t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
        t.app.get<TransaccionPort>(TRANSACCION),
        t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS),
        renderer,
        t.almacen,
      );
    });

    async function aprobadoConPdf(): Promise<string> {
      const { documentoId } = await inspeccionCerradaConInforme();
      expect((await http.post(`/documentos/${documentoId}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor)).status).toBe(201);
      await generar.ejecutar(documentoId);
      return documentoId;
    }

    it('el Supervisor marca como enviado un documento aprobado: queda ENVIADO con historial y auditoría', async () => {
      const id = await aprobadoConPdf();

      const res = await http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'ENVIADO' }, supervisor);

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ id, estado: 'ENVIADO', codigo: expect.stringMatching(/^INFORME-/), numeroCorrelativo: 1 });
      const detalle = await http.get(`/documentos/${id}`, supervisor);
      expect(detalle.body.transiciones.at(-1)).toMatchObject({ estadoAnterior: 'APROBADO', estadoNuevo: 'ENVIADO', actorUsuario: 'SUP.OBS' });
      const eventos = await t.db.query(`SELECT payload_nuevo FROM auditoria_eventos WHERE entidad_id = $1 AND accion = 'TRANSICION'`, [id]);
      expect(eventos.rows.map((r) => r.payload_nuevo.estado)).toContain('ENVIADO');
      // Enviado sigue siendo descargable.
      expect((await http.get(`/documentos/${id}/pdf`, supervisor)).status).toBe(200);
    });

    it('cada descarga queda auditada (quién, cuándo, documento y SHA-256), con los mismos bytes', async () => {
      const id = await aprobadoConPdf();
      const admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.DESC');

      const a = await http.get(`/documentos/${id}/pdf`, supervisor).buffer(true).parse(binario);
      const b = await http.get(`/documentos/${id}/pdf`, admin).buffer(true).parse(binario);

      expect(a.status).toBe(200);
      expect((a.body as Buffer).equals(b.body as Buffer)).toBe(true);
      const sha = createHash('sha256').update(a.body as Buffer).digest('hex');
      const { rows } = await t.db.query(
        `SELECT actor_usuario, actor_rol, modulo, entidad, entidad_id, payload_nuevo, created_at FROM auditoria_eventos
         WHERE entidad_id = $1 AND accion = 'DESCARGAR_PDF' ORDER BY created_at`,
        [id],
      );
      const detalle = await http.get(`/documentos/${id}`, supervisor);
      expect(rows).toEqual([
        { actor_usuario: 'SUP.OBS', actor_rol: 'SUPERVISOR', modulo: 'DOCUMENTOS', entidad: 'documento', entidad_id: id, payload_nuevo: { codigo: detalle.body.codigo, sha256: sha }, created_at: expect.any(Date) },
        { actor_usuario: 'ADM.DESC', actor_rol: 'ADMINISTRADOR', modulo: 'DOCUMENTOS', entidad: 'documento', entidad_id: id, payload_nuevo: { codigo: detalle.body.codigo, sha256: sha }, created_at: expect.any(Date) },
      ]);
    });

    it('una descarga fallida (409, aún sin PDF) no se audita como descarga', async () => {
      const { documentoId } = await inspeccionCerradaConInforme();
      expect((await http.get(`/documentos/${documentoId}/pdf`, supervisor)).status).toBe(409);
      const { rows } = await t.db.query(`SELECT count(*)::int AS n FROM auditoria_eventos WHERE accion = 'DESCARGAR_PDF'`);
      expect(rows[0].n).toBe(0);
    });
  });
});

function binario(res: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void): void {
  const partes: Buffer[] = [];
  res.on('data', (p: Buffer) => partes.push(p));
  res.on('end', () => cb(null, Buffer.concat(partes)));
}
