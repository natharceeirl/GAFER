/**
 * evidencias-inspeccion.e2e-spec.ts
 * Fotos y firma del cliente sincronizadas desde el campo (REGISTRO_ARCHIVO) contra la aplicación real y PostgreSQL:
 * quedan como evidencia de la inspección y llegan a los datos del PDF del documento de esa inspección.
 * El almacenamiento va en memoria (t.almacen).
 */
import { randomUUID } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { leerMigraciones } from '../../src/database/migrator';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import {
  DatosInformePdf,
  DOCUMENTO_PDF_DATOS,
  DocumentoPdfDatosPort,
  PdfRendererPort,
} from '../../src/documentos/domain/ports/pdf.ports';
import { GenerarPdfDocumentoUseCase } from '../../src/documentos/application/generar-pdf-documento.usecase';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../../src/documentos/domain/ports/documento.repository';
import { TRANSACCION, TransaccionPort } from '../../src/documentos/domain/ports/transaccion.port';

/** PNG de 1x1 píxel y cabecera JPEG mínima: solo para pruebas. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=', 'base64');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
const SHA = 'c'.repeat(64);

describe('Evidencias de la inspección: fotos y firma del cliente (REGISTRO_ARCHIVO)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let datos: DocumentoPdfDatosPort;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    datos = t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId });
  });

  afterAll(async () => {
    await t.close();
  });

  async function abrirInspeccion(): Promise<string> {
    const res = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  /** Como la arma el teléfono: la ruta local lleva el id del servicio (agregado local), no el de la inspección. */
  function registroArchivo(inspeccionId: string, tipo: 'PHOTO' | 'SIGNATURE', capturedAt: string) {
    const fileId = randomUUID();
    const ruta =
      tipo === 'PHOTO'
        ? `inspections/INS_${esc.servicioId}/photos/PH_${fileId}.jpg`
        : `inspections/INS_${esc.servicioId}/signatures/SIG_${fileId}.png`;
    return {
      fileId,
      clave: ruta.replace(`INS_${esc.servicioId}`, `INS_${inspeccionId}`),
      operacion: {
        operationId: randomUUID(),
        tipo: 'REGISTRO_ARCHIVO',
        agregadoId: inspeccionId,
        actorId: esc.tecnicoId,
        clienteTimestamp: capturedAt,
        payload: {
          fileId,
          fileType: tipo,
          localPathRelative: ruta,
          sha256: SHA,
          sizeBytes: 100,
          mimeType: tipo === 'PHOTO' ? 'image/jpeg' : 'image/png',
          pinned: tipo === 'SIGNATURE',
          capturedAt,
        },
      },
    };
  }

  const sincronizar = (inspeccionId: string, operaciones: object[]) =>
    http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { inspeccionId, operaciones }, tecnico);

  it('la migración 011 es idempotente', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('011_inspeccion_evidencias.up.sql');
    for (let vuelta = 0; vuelta < 3; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('REGISTRO_ARCHIVO guarda la evidencia con la clave de la inspección del servidor; reenviar no la duplica', async () => {
    const insp = await abrirInspeccion();
    const foto = registroArchivo(insp, 'PHOTO', '2026-11-30T14:05:00.000Z');
    const firma = registroArchivo(insp, 'SIGNATURE', '2026-11-30T14:10:00.000Z');

    const res = await sincronizar(insp, [foto.operacion, firma.operacion]);
    expect(res.status).toBe(201);
    expect(res.body.procesadas).toHaveLength(2);
    expect((await sincronizar(insp, [foto.operacion])).body.omitidasIdempotentes).toEqual([foto.operacion.operationId]);

    const { rows } = await t.db.query(
      'SELECT id, tipo, storage_key, sha256, mime_type, actor_id FROM inspecciones_evidencias WHERE inspeccion_id = $1 ORDER BY capturada_en',
      [insp],
    );
    expect(rows).toEqual([
      { id: foto.fileId, tipo: 'PHOTO', storage_key: foto.clave, sha256: SHA, mime_type: 'image/jpeg', actor_id: esc.tecnicoId },
      { id: firma.fileId, tipo: 'SIGNATURE', storage_key: firma.clave, sha256: SHA, mime_type: 'image/png', actor_id: esc.tecnicoId },
    ]);
  });

  describe('datos del PDF del documento de la inspección', () => {
    async function documentoDeInspeccion(inspeccionId: string, firmaCliente = ''): Promise<string> {
      const res = await http.post(
        '/documentos',
        { clienteId: esc.clienteId, tipo: 'INFORME', proyectoId: esc.proyectoId },
        await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.EVID'),
      );
      expect(res.status).toBe(201);
      await t.db.query('UPDATE documentos SET inspeccion_id = $1, firma_cliente = $2 WHERE id = $3', [inspeccionId, firmaCliente, res.body.id]);
      return res.body.id as string;
    }

    it('carga la firma del cliente y las fotos desde el almacenamiento', async () => {
      const insp = await abrirInspeccion();
      const foto = registroArchivo(insp, 'PHOTO', '2026-11-30T14:05:00.000Z');
      const firma = registroArchivo(insp, 'SIGNATURE', '2026-11-30T14:10:00.000Z');
      expect((await sincronizar(insp, [foto.operacion, firma.operacion])).status).toBe(201);
      await t.almacen.guardar(foto.clave, JPEG);
      await t.almacen.guardar(firma.clave, PNG);

      const cargados = await datos.cargar(await documentoDeInspeccion(insp));

      expect(cargados!.firmaCliente?.equals(PNG)).toBe(true);
      expect(cargados!.fotos).toHaveLength(1);
      expect(cargados!.fotos[0].imagen.equals(JPEG)).toBe(true);
      // Hora de Lima (UTC-5).
      expect(cargados!.fotos[0]).toMatchObject({ fecha: '2026-11-30', hora: '09:05' });
    });

    it('omite fotos que no están en el almacenamiento o no son PNG/JPEG y no inventa una firma', async () => {
      const insp = await abrirInspeccion();
      const ausente = registroArchivo(insp, 'PHOTO', '2026-11-30T14:05:00.000Z');
      const corrupta = registroArchivo(insp, 'PHOTO', '2026-11-30T14:06:00.000Z');
      expect((await sincronizar(insp, [ausente.operacion, corrupta.operacion])).status).toBe(201);
      await t.almacen.guardar(corrupta.clave, Buffer.from('no es imagen'));

      const cargados = await datos.cargar(await documentoDeInspeccion(insp));

      expect(cargados!.fotos).toEqual([]);
      expect(cargados!.firmaCliente).toBeNull();
    });

    it('el renderizador recibe la firma y las fotos al generar el PDF aprobado, y un PDF emitido no se vuelve a generar', async () => {
      const insp = await abrirInspeccion();
      const foto = registroArchivo(insp, 'PHOTO', '2026-11-30T14:05:00.000Z');
      const firma = registroArchivo(insp, 'SIGNATURE', '2026-11-30T14:10:00.000Z');
      expect((await sincronizar(insp, [foto.operacion, firma.operacion])).status).toBe(201);
      await t.almacen.guardar(foto.clave, JPEG);
      await t.almacen.guardar(firma.clave, PNG);
      const id = await documentoDeInspeccion(insp);
      const supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.EVID');
      for (const nuevoEstado of ['CERRADO', 'ENVIADO_A_REVISION', 'APROBADO']) {
        expect((await http.post(`/documentos/${id}/transicion`, { nuevoEstado }, supervisor)).status).toBe(201);
      }
      const recibidos: DatosInformePdf[] = [];
      const renderer: PdfRendererPort = {
        renderizar: async (d) => {
          recibidos.push(d);
          return Buffer.from(`%PDF-1.4\n% ${d.documento.codigo}\n`);
        },
      };
      const generar = new GenerarPdfDocumentoUseCase(
        t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
        t.app.get<TransaccionPort>(TRANSACCION),
        datos,
        renderer,
        t.almacen,
      );

      await generar.ejecutar(id);
      // Después de emitido, cambiar las evidencias no altera el PDF: no se vuelve a renderizar.
      await t.almacen.guardar(firma.clave, JPEG);
      await generar.ejecutar(id);

      expect(recibidos).toHaveLength(1);
      expect(recibidos[0].firmaCliente?.equals(PNG)).toBe(true);
      expect(recibidos[0].fotos.map((f) => f.imagen.equals(JPEG))).toEqual([true]);
    });

    it('la firma guardada en el documento prevalece sobre la de la inspección', async () => {
      const insp = await abrirInspeccion();
      const firma = registroArchivo(insp, 'SIGNATURE', '2026-11-30T14:10:00.000Z');
      expect((await sincronizar(insp, [firma.operacion])).status).toBe(201);
      await t.almacen.guardar(firma.clave, PNG);
      const otraFirma = 'documentos/firmas/cliente.jpg';
      await t.almacen.guardar(otraFirma, JPEG);

      const cargados = await datos.cargar(await documentoDeInspeccion(insp, otraFirma));

      expect(cargados!.firmaCliente?.equals(JPEG)).toBe(true);
    });
  });
});
