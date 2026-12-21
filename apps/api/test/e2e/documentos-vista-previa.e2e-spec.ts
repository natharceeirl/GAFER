/**
 * documentos-vista-previa.e2e-spec.ts
 * Vista previa (borrador) del PDF de un documento en revisión contra la aplicación real. La cola y el almacenamiento
 * van en memoria; la base es PostgreSQL real y el cargador de datos es el mismo del PDF final.
 *
 * Historial de versiones
 *   v1.0  2026-12-21  ihuayhuam  Creación del archivo.
 */
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { GenerarVistaPreviaUseCase } from '../../src/documentos/application/generar-vista-previa.usecase';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../../src/documentos/domain/ports/documento.repository';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort, DatosInformePdf } from '../../src/documentos/domain/ports/pdf.ports';
import { claveVistaPrevia } from '../../src/documentos/domain/vista-previa';

describe('Vista previa (borrador) del PDF en revisión', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let generar: GenerarVistaPreviaUseCase;
  const dibujados: DatosInformePdf[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    // Hace lo que el worker: mismo cargador de datos del PDF final, dibujo simulado.
    generar = new GenerarVistaPreviaUseCase(
      t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
      t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS),
      {
        renderizar: async (d) => {
          dibujados.push(d);
          return Buffer.from(`%PDF-1.4\n% BORRADOR ${d.documento.codigo}\n`);
        },
      },
      t.almacen,
    );
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    t.cola.trabajos.length = 0;
    t.colaVistaPrevia.vaciar();
    t.almacen.vaciar();
    dibujados.length = 0;
  });

  afterAll(async () => {
    await t.close();
  });

  const supervisor = () => autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.UNO');

  async function enRevision(): Promise<string> {
    const res = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'INFORME', proyectoId: esc.proyectoId }, await supervisor());
    expect(res.status).toBe(201);
    for (const estado of ['CERRADO', 'ENVIADO_A_REVISION']) {
      expect((await http.post(`/documentos/${res.body.id}/transicion`, { nuevoEstado: estado }, await supervisor())).status).toBe(201);
    }
    return res.body.id;
  }

  async function filaDocumento(id: string) {
    const { rows } = await t.db.query(
      `SELECT estado, numero_correlativo, codigo, pdf_estado, pdf_storage_key, pdf_sha256, pdf_version, pdf_intentos FROM documentos WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  it('Administrador y Supervisor la piden, el worker la dibuja y se ve sin tocar el documento ni su PDF final', async () => {
    const id = await enRevision();
    const antes = await filaDocumento(id);

    const pedido = await http.post(`/documentos/${id}/vista-previa`, {}, await supervisor());
    expect(pedido.status).toBe(202);
    expect(pedido.body).toEqual({ solicitudId: expect.any(String), estado: 'PENDIENTE', error: null });
    const { solicitudId } = pedido.body;
    expect(t.colaVistaPrevia.trabajos).toEqual([{ documentoId: id, solicitudId }]);
    expect((await http.post(`/documentos/${id}/vista-previa`, {}, await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.UNO'))).status).toBe(202);

    expect((await http.get(`/documentos/${id}/vista-previa/${solicitudId}`, autorizacion('SUPERVISOR'))).body.estado).toBe('PENDIENTE');
    await generar.ejecutar({ documentoId: id, solicitudId });
    t.colaVistaPrevia.terminar(solicitudId, 'LISTA');
    expect((await http.get(`/documentos/${id}/vista-previa/${solicitudId}`, autorizacion('SUPERVISOR'))).body).toEqual({
      solicitudId,
      estado: 'LISTA',
      error: null,
    });

    // Mismo cargador del PDF final, con los datos del documento en revisión.
    expect(dibujados[0].documento).toMatchObject({ id, codigo: antes.codigo, estado: 'ENVIADO_A_REVISION' });

    const archivo = await fetch(`${t.baseUrl}/api/documentos/${id}/vista-previa/${solicitudId}/pdf`, { headers: autorizacion('SUPERVISOR') });
    expect(archivo.status).toBe(200);
    expect(archivo.headers.get('content-type')).toBe('application/pdf');
    expect(archivo.headers.get('content-disposition')).toBe(`inline; filename="BORRADOR-${antes.codigo}.pdf"`);
    expect(archivo.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await archivo.arrayBuffer()).toString()).toContain(`BORRADOR ${antes.codigo}`);

    // Nada del PDF final: ni archivo, ni huella, ni versión, ni número, ni estado.
    expect(await filaDocumento(id)).toEqual(antes);
    expect(antes).toMatchObject({ estado: 'ENVIADO_A_REVISION', pdf_estado: null, pdf_storage_key: null, pdf_sha256: null });
    expect(t.cola.trabajos).toHaveLength(0);
    expect(await t.almacen.obtener(claveVistaPrevia(id, solicitudId))).not.toBeNull();
    const versiones = await t.db.query(`SELECT 1 FROM documentos_versiones_pdf WHERE documento_id = $1`, [id]);
    expect(versiones.rows).toHaveLength(0);

    // Las rutas del PDF final no entregan el borrador.
    expect((await http.get(`/documentos/${id}/pdf`, autorizacion('SUPERVISOR'))).status).toBe(409);
  });

  it('el Técnico no la pide ni la ve (403)', async () => {
    const id = await enRevision();
    const { body } = await http.post(`/documentos/${id}/vista-previa`, {}, await supervisor());
    expect((await http.post(`/documentos/${id}/vista-previa`, {}, autorizacion('TECNICO_OPERADOR'))).status).toBe(403);
    expect((await http.get(`/documentos/${id}/vista-previa/${body.solicitudId}`, autorizacion('TECNICO_OPERADOR'))).status).toBe(403);
    expect((await http.get(`/documentos/${id}/vista-previa/${body.solicitudId}/pdf`, autorizacion('TECNICO_OPERADOR'))).status).toBe(403);
    expect(t.colaVistaPrevia.trabajos).toHaveLength(1);
  });

  it('un documento aprobado responde 409 con el estado legible y no encola', async () => {
    const id = await enRevision();
    expect((await http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'APROBADO' }, await supervisor())).status).toBe(201);
    const res = await http.post(`/documentos/${id}/vista-previa`, {}, await supervisor());
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('solo está disponible mientras el documento está en revisión u observado');
    expect(res.body.message).toContain('Aprobado');
    expect(t.colaVistaPrevia.trabajos).toHaveLength(0);
  });

  it('una solicitud de otro documento no se entrega (404)', async () => {
    const a = await enRevision();
    const b = await enRevision();
    const { body } = await http.post(`/documentos/${a}/vista-previa`, {}, await supervisor());
    await generar.ejecutar({ documentoId: a, solicitudId: body.solicitudId });
    expect((await http.get(`/documentos/${b}/vista-previa/${body.solicitudId}`, autorizacion('SUPERVISOR'))).status).toBe(404);
    expect((await http.get(`/documentos/${b}/vista-previa/${body.solicitudId}/pdf`, autorizacion('SUPERVISOR'))).status).toBe(404);
  });
});
