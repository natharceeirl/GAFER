/**
 * fotos-pendientes.e2e-spec.ts
 * GAF-39 (decisión C15): las fotos y firmas se suben aparte de los datos. Una evidencia que la sincronización referencia
 * antes de que su archivo llegue aparece PENDIENTE en el detalle del documento y en los datos del PDF; cuando el archivo
 * está en el almacenamiento (lo confirme el teléfono o lo compruebe el servidor al consultar) queda RECIBIDA y asociada a
 * su inspección. La subida se puede reanudar (pedir otra URL para una evidencia pendiente, aun con la inspección cerrada)
 * y confirmar dos veces es inofensivo. Un documento con evidencias pendientes no se aprueba (409): el PDF es inmutable.
 * Contra la aplicación real y PostgreSQL; almacenamiento y cola en memoria.
 */
import { randomUUID } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { leerMigraciones } from '../../src/database/migrator';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=', 'base64');

describe('Fotos pendientes de llegar al servidor (GAF-39)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let tecnico: Record<string, string>;
  let supervisor: Record<string, string>;
  let datos: DocumentoPdfDatosPort;

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
    datos = t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
    t.almacen.fallarExiste = null;
    t.cola.trabajos.length = 0;
    esc = await crearEscenario(http);
    tecnico = autorizacion('TECNICO_OPERADOR', { id: esc.tecnicoId, usuario: 'TEC.FOTOS' });
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.FOTOS');
  });

  afterAll(async () => {
    await t.close();
  });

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
          sha256: 'e'.repeat(64),
          sizeBytes: 100,
          mimeType: tipo === 'PHOTO' ? 'image/jpeg' : 'image/png',
          pinned: tipo === 'SIGNATURE',
          capturedAt,
        },
      },
    };
  }

  /** El técnico sincroniza una foto y una firma (sin sus archivos) y cierra: el informe queda en revisión. */
  async function informeConEvidenciasSinArchivo() {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    const inspeccionId = abierta.body.id as string;
    const foto = registroArchivo(inspeccionId, 'PHOTO', '2026-11-30T14:05:00.000Z');
    const firma = registroArchivo(inspeccionId, 'SIGNATURE', '2026-11-30T14:10:00.000Z');
    const sync = await http.post(
      `/operaciones/inspecciones/${inspeccionId}/sincronizar`,
      { operaciones: [foto.operacion, firma.operacion] },
      tecnico,
    );
    expect(sync.status).toBe(201);
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {}, tecnico)).status).toBe(201);
    const { rows } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    return { inspeccionId, documentoId: rows[0].id as string, foto, firma };
  }

  const detalle = (id: string) => http.get(`/documentos/${id}`, supervisor);
  const aprobar = (id: string) => http.post(`/documentos/${id}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor);
  const confirmar = (key: string, quien = tecnico) => http.post('/mantenimiento/storage/evidencias/confirmar', { key }, quien);
  const pedirUrl = (key: string) => http.post('/mantenimiento/storage/upload-url', { key, contentType: 'image/jpeg' }, tecnico);

  it('la migración 016 es idempotente', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('016_evidencia_recibida.up.sql');
    for (let vuelta = 0; vuelta < 3; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('una foto referenciada antes de llegar aparece PENDIENTE en el detalle y en los datos del PDF', async () => {
    const { documentoId, foto, firma } = await informeConEvidenciasSinArchivo();

    const res = await detalle(documentoId);

    expect(res.status).toBe(200);
    expect(res.body.evidencias).toEqual([
      { id: foto.fileId, tipo: 'PHOTO', storageKey: foto.clave, capturadaEn: '2026-11-30T14:05:00.000Z', estado: 'PENDIENTE', recibidaEn: null },
      { id: firma.fileId, tipo: 'SIGNATURE', storageKey: firma.clave, capturadaEn: '2026-11-30T14:10:00.000Z', estado: 'PENDIENTE', recibidaEn: null },
    ]);
    const cargados = await datos.cargar(documentoId);
    expect(cargados!.fotos).toEqual([]);
    expect(cargados!.fotosPendientes).toBe(1);
  });

  it('con evidencias pendientes no se aprueba (409 con un mensaje claro); al llegar, se aprueba', async () => {
    const { documentoId, foto, firma } = await informeConEvidenciasSinArchivo();

    const bloqueada = await aprobar(documentoId);
    expect(bloqueada.status).toBe(409);
    expect(bloqueada.body.message).toContain('1 foto y 1 firma de la inspección aún no llegan al servidor');
    expect((await detalle(documentoId)).body.estado).toBe('ENVIADO_A_REVISION');
    expect(t.cola.trabajos).toEqual([]);

    await t.almacen.guardar(foto.clave, JPEG);
    await t.almacen.guardar(firma.clave, PNG);

    expect((await aprobar(documentoId)).status).toBe(201);
    expect(t.cola.trabajos).toEqual([documentoId]);
  });

  it('el teléfono confirma la subida: queda RECIBIDA y asociada a su inspección; confirmar dos veces es inofensivo', async () => {
    const { inspeccionId, documentoId, foto } = await informeConEvidenciasSinArchivo();

    const sinArchivo = await confirmar(foto.clave);
    expect(sinArchivo.status).toBe(409);
    expect(sinArchivo.body.message).toContain('aún no está en el almacenamiento');

    await t.almacen.guardar(foto.clave, JPEG);
    const primera = await confirmar(foto.clave);
    expect(primera.status).toBe(201);
    expect(primera.body).toMatchObject({ key: foto.clave, estado: 'RECIBIDA', registrada: true });
    const { rows } = await t.db.query('SELECT inspeccion_id, recibida_en FROM inspecciones_evidencias WHERE id = $1', [foto.fileId]);
    expect(rows[0].inspeccion_id).toBe(inspeccionId);
    expect(rows[0].recibida_en).not.toBeNull();

    const segunda = await confirmar(foto.clave);
    expect(segunda.status).toBe(201);
    expect(segunda.body).toMatchObject({ estado: 'RECIBIDA', registrada: true });
    const despues = await t.db.query('SELECT recibida_en FROM inspecciones_evidencias WHERE id = $1', [foto.fileId]);
    expect(despues.rows[0].recibida_en).toEqual(rows[0].recibida_en);

    const evidencia = (await detalle(documentoId)).body.evidencias.find((e: { id: string }) => e.id === foto.fileId);
    expect(evidencia).toMatchObject({ estado: 'RECIBIDA', recibidaEn: new Date(rows[0].recibida_en).toISOString() });
  });

  it('sin confirmación, el servidor detecta el archivo al consultar el documento (HEAD en el almacenamiento)', async () => {
    const { documentoId, foto } = await informeConEvidenciasSinArchivo();
    await t.almacen.guardar(foto.clave, JPEG);

    const evidencias = (await detalle(documentoId)).body.evidencias as Array<{ id: string; estado: string }>;

    expect(evidencias.find((e) => e.id === foto.fileId)?.estado).toBe('RECIBIDA');
    const { rows } = await t.db.query('SELECT recibida_en FROM inspecciones_evidencias WHERE id = $1', [foto.fileId]);
    expect(rows[0].recibida_en).not.toBeNull();
  });

  it('si el almacenamiento no responde, la evidencia sigue pendiente y la aprobación se bloquea', async () => {
    const { documentoId, foto, firma } = await informeConEvidenciasSinArchivo();
    await t.almacen.guardar(foto.clave, JPEG);
    await t.almacen.guardar(firma.clave, PNG);
    t.almacen.fallarExiste = new Error('MinIO caído');

    expect((await detalle(documentoId)).body.evidencias.map((e: { estado: string }) => e.estado)).toEqual(['PENDIENTE', 'PENDIENTE']);
    expect((await aprobar(documentoId)).status).toBe(409);
  });

  it('confirmar un archivo que la sincronización aún no referencia responde que llegó pero no está registrado', async () => {
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: esc.servicioId }, tecnico);
    const clave = `inspections/INS_${abierta.body.id}/photos/PH_${randomUUID()}.jpg`;
    await t.almacen.guardar(clave, JPEG);

    const res = await confirmar(clave);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ key: clave, estado: 'RECIBIDA', registrada: false });
  });

  it('un técnico ajeno a la inspección no confirma sus evidencias (403)', async () => {
    const { foto } = await informeConEvidenciasSinArchivo();
    await t.almacen.guardar(foto.clave, JPEG);
    const otro = autorizacion('TECNICO_OPERADOR', { id: randomUUID(), usuario: 'TEC.OTRO' });

    expect((await confirmar(foto.clave, otro)).status).toBe(403);
  });

  describe('subida reanudable con la inspección ya cerrada', () => {
    it('pedir otra URL para una evidencia pendiente está permitido, las veces que haga falta', async () => {
      const { foto } = await informeConEvidenciasSinArchivo();

      const primera = await pedirUrl(foto.clave);
      const segunda = await pedirUrl(foto.clave);

      expect(primera.status).toBe(201);
      expect(segunda.status).toBe(201);
      expect(segunda.body).toMatchObject({ key: foto.clave });
      expect(typeof segunda.body.uploadUrl).toBe('string');
    });

    it('una evidencia ya recibida no se vuelve a subir (409): el archivo que llegó no se reemplaza', async () => {
      const { foto } = await informeConEvidenciasSinArchivo();
      await t.almacen.guardar(foto.clave, JPEG);
      expect((await confirmar(foto.clave)).status).toBe(201);

      const res = await pedirUrl(foto.clave);

      expect(res.status).toBe(409);
      expect(res.body.message).toContain('ya llegó al servidor');
    });

    it('una clave que la sincronización no registró sigue sin poder subirse a una inspección cerrada (403)', async () => {
      const { inspeccionId } = await informeConEvidenciasSinArchivo();

      const res = await pedirUrl(`inspections/INS_${inspeccionId}/photos/PH_${randomUUID()}.jpg`);

      expect(res.status).toBe(403);
    });
  });
});
