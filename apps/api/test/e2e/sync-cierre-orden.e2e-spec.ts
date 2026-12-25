import { randomUUID } from 'crypto';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, crearEscenario, Escenario } from '../support/fixtures';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=', 'base64');

/**
 * Orden entre los datos del formulario y el cierre de la inspección (prueba real en emulador: se cerró sin señal y,
 * al reconectar, el cierre llegó antes que el formulario). El informe debe mostrar la conformidad del cliente (nombre,
 * cargo, firma) y las horas de inicio y término en cualquiera de los dos órdenes, mientras no esté aprobado.
 */
describe('Sincronización: formulario y cierre en cualquier orden', () => {
  let t: TestApp;

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
  });

  async function abrir() {
    const http = api(t.baseUrl);
    const escenario = await crearEscenario(http);
    const tecnico = autorizacion('TECNICO_OPERADOR', { id: escenario.tecnicoId });
    const abierta = await http.post('/operaciones/inspecciones', { servicioId: escenario.servicioId }, tecnico);
    expect(abierta.status).toBe(201);
    return { http, escenario, tecnico, inspeccionId: abierta.body.id as string };
  }

  function operacionesDelServicio(escenario: Escenario, inspeccionId: string) {
    const fileId = randomUUID();
    const ruta = `inspections/INS_${escenario.servicioId}/signatures/SIG_${fileId}.png`;
    const operacion = (tipo: string, payload: object, clienteTimestamp = '2026-12-20T15:29:00.000Z') => ({
      operationId: randomUUID(), tipo, agregadoId: inspeccionId, actorId: escenario.tecnicoId, clienteTimestamp, payload,
    });
    const firma = operacion('REGISTRO_ARCHIVO', {
      fileId, fileType: 'SIGNATURE', localPathRelative: ruta, sha256: 'f'.repeat(64),
      sizeBytes: PNG.length, mimeType: 'image/png', pinned: true, capturedAt: '2026-12-20T15:25:00.000Z',
    }, '2026-12-20T15:25:00.000Z');
    const formulario = operacion('REGISTRO_SERVICIO_CAMPO', {
      servicioId: escenario.servicioId,
      estado: 'ENVIADO_A_REVISION',
      tipoServicio: 'DSS',
      fecha: '2026-12-20',
      horaInicio: '09:55',
      horaFin: '10:29',
      areas: 'Almacén',
      firmanteNombre: 'Ana Ruiz',
      firmanteCargo: 'Jefa de almacén',
      responsableNoDisponible: false,
    });
    return { firma, formulario, claveFirma: ruta.replace(escenario.servicioId, inspeccionId) };
  }

  async function documentoDe(inspeccionId: string) {
    const { rows: [documento] } = await t.db.query('SELECT id, estado FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    return documento as { id: string; estado: string };
  }

  async function horasDe(inspeccionId: string) {
    const { rows: [fila] } = await t.db.query(
      `SELECT to_char(hora_inicio, 'HH24:MI') AS inicio, to_char(hora_fin, 'HH24:MI') AS fin FROM inspecciones WHERE id = $1`,
      [inspeccionId],
    );
    return fila as { inicio: string | null; fin: string | null };
  }

  const pdfDe = (documentoId: string) => t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(documentoId);

  async function esperarConformidadCompleta(inspeccionId: string, claveFirma: string) {
    expect(await horasDe(inspeccionId)).toEqual({ inicio: '09:55', fin: '10:29' });
    const documento = await documentoDe(inspeccionId);
    expect(documento.estado).toBe('ENVIADO_A_REVISION');

    let pdf = await pdfDe(documento.id);
    expect(pdf?.inspeccion).toMatchObject({ horaInicio: expect.stringMatching(/^09:55/), horaFin: expect.stringMatching(/^10:29/) });
    expect(pdf?.registro?.conformidad).toMatchObject({ nombre: 'Ana Ruiz', cargo: 'Jefa de almacén', responsableNoDisponible: false });
    // La firma del cliente queda pendiente hasta que llegue su archivo; luego el PDF la dibuja.
    expect(pdf?.firmaCliente).toBeNull();
    await t.almacen.guardar(claveFirma, PNG);
    pdf = await pdfDe(documento.id);
    expect(pdf?.firmaCliente).toEqual(PNG);
  }

  it('datos antes del cierre: el informe lleva la conformidad, la firma y las horas del formulario', async () => {
    const { http, escenario, tecnico, inspeccionId } = await abrir();
    const { firma, formulario, claveFirma } = operacionesDelServicio(escenario, inspeccionId);

    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [firma, formulario] }, tecnico);
    expect(sync.status).toBe(201);
    expect(sync.body.procesadas).toEqual([firma.operationId, formulario.operationId]);
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos: [] }, tecnico)).status).toBe(201);

    await esperarConformidadCompleta(inspeccionId, claveFirma);
    const misServicios = await http.get('/operaciones/inspecciones/mis-servicios', tecnico);
    expect(misServicios.body.find((s: { id: string }) => s.id === inspeccionId)).toMatchObject({ horaInicio: '09:55', horaFin: '10:29' });
  });

  it('cierre antes que los datos: el formulario que llega después completa la conformidad, la firma y las horas', async () => {
    const { http, escenario, tecnico, inspeccionId } = await abrir();
    const { firma, formulario, claveFirma } = operacionesDelServicio(escenario, inspeccionId);

    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos: [] }, tecnico)).status).toBe(201);
    // Sin el registro de la firma, el técnico no puede subir su archivo a una inspección cerrada.
    const subidaAntes = await http.post('/mantenimiento/storage/upload-url', { key: claveFirma, contentType: 'image/png' }, tecnico);
    expect(subidaAntes.status).toBe(403);

    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [firma, formulario] }, tecnico);
    expect(sync.status).toBe(201);
    expect(sync.body.procesadas).toEqual([firma.operationId, formulario.operationId]);
    expect(sync.body.conflictos).toEqual([]);
    // Registrada la firma, su archivo ya se puede subir (queda pendiente hasta que llegue).
    const subida = await http.post('/mantenimiento/storage/upload-url', { key: claveFirma, contentType: 'image/png' }, tecnico);
    expect(subida.status).toBe(201);

    await esperarConformidadCompleta(inspeccionId, claveFirma);
  });

  it('cierre antes que los datos: lo que no completa el informe (estaciones) queda como conflicto, sin reabrir nada', async () => {
    const { http, escenario, tecnico, inspeccionId } = await abrir();
    const { formulario } = operacionesDelServicio(escenario, inspeccionId);
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos: [] }, tecnico)).status).toBe(201);
    const estacion = { ...formulario, operationId: randomUUID(), tipo: 'REGISTRO_ESTACION', payload: { numeroEstacion: 1, huboConsumo: false } };

    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [formulario, estacion] }, tecnico);

    expect(sync.status).toBe(201);
    expect(sync.body.procesadas).toEqual([formulario.operationId]);
    expect(sync.body.conflictos.map((c: { operationId: string }) => c.operationId)).toEqual([estacion.operationId]);
    const { rows: [inspeccion] } = await t.db.query('SELECT estado FROM inspecciones WHERE id = $1', [inspeccionId]);
    expect(inspeccion.estado).toBe('CERRADO');
  });

  it('si el informe ya se cerró con su formulario, uno que llega después no lo reemplaza', async () => {
    const { http, escenario, tecnico, inspeccionId } = await abrir();
    const { formulario } = operacionesDelServicio(escenario, inspeccionId);
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [formulario] }, tecnico)).status).toBe(201);
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos: [] }, tecnico)).status).toBe(201);
    const otro = { ...formulario, operationId: randomUUID(), payload: { ...formulario.payload, horaInicio: '07:00', firmanteNombre: 'Otra persona' } };

    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [otro] }, tecnico);

    expect(sync.status).toBe(409);
    expect(await horasDe(inspeccionId)).toEqual({ inicio: '09:55', fin: '10:29' });
    const pdf = await pdfDe((await documentoDe(inspeccionId)).id);
    expect(pdf?.registro?.conformidad).toMatchObject({ nombre: 'Ana Ruiz' });
  });

  it('un informe aprobado no admite datos tardíos (409)', async () => {
    const { http, escenario, tecnico, inspeccionId } = await abrir();
    const { firma, formulario } = operacionesDelServicio(escenario, inspeccionId);
    expect((await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, { consumos: [] }, tecnico)).status).toBe(201);
    const supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.SYNC');
    const aprobado = await http.post(`/documentos/${(await documentoDe(inspeccionId)).id}/transicion`, { nuevoEstado: 'APROBADO' }, supervisor);
    expect(aprobado.status).toBe(201);

    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, { operaciones: [firma, formulario] }, tecnico);

    expect(sync.status).toBe(409);
    expect(await horasDe(inspeccionId)).toEqual({ inicio: null, fin: null });
  });
});
