import { randomUUID } from 'crypto';
import { ContenidoInformeSchema } from '@gafer/contracts';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, crearEscenario } from '../support/fixtures';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=', 'base64');

describe('Contenido del informe antes de aprobar', () => {
  let t: TestApp;

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await resetDb(t.db);
    t.almacen.vaciar();
  });

  it('sirve el snapshot y las imágenes de la inspección con permisos de revisión', async () => {
    const http = api(t.baseUrl);
    const escenario = await crearEscenario(http);
    const tecnico = autorizacion('TECNICO_OPERADOR', { id: escenario.tecnicoId });
    const supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.CONTENIDO');
    const abrir = await http.post('/operaciones/inspecciones', { servicioId: escenario.servicioId }, tecnico);
    expect(abrir.status).toBe(201);
    const inspeccionId = abrir.body.id as string;
    const fileId = randomUUID();
    const capturadaEn = new Date().toISOString();
    const ruta = `inspections/INS_${escenario.servicioId}/photos/PH_${fileId}.jpg`;
    const clave = ruta.replace(escenario.servicioId, inspeccionId);
    const personal = { nombre: 'María Paredes', cargo: 'Técnica', dni: '12345678', rol: 'OPERADOR_TECNICO' };
    const operacion = (tipo: string, payload: object) => ({
      operationId: randomUUID(), tipo, agregadoId: inspeccionId, actorId: escenario.tecnicoId, clienteTimestamp: capturadaEn, payload,
    });

    const sync = await http.post(`/operaciones/inspecciones/${inspeccionId}/sincronizar`, {
      operaciones: [
        operacion('REGISTRO_SERVICIO_CAMPO', {
          servicioId: escenario.servicioId, estado: 'ENVIADO_A_REVISION', areas: 'Almacén', personalDetalle: [personal],
          firmaTecnico: `data:image/png;base64,${PNG.toString('base64')}`,
        }),
        operacion('REGISTRO_SERVICIO_DRT', {
          servicioId: escenario.servicioId, cebosInstalados: 1, areaTratadaM2: 120,
          planillaEstaciones: [{ numero: 1, tipoEstacion: 'CEBO_RATICIDA', estado: 'SIN_ACTIVIDAD', consumoGramos: 0 }],
        }),
        operacion('REGISTRO_ARCHIVO', {
          fileId, fileType: 'PHOTO', localPathRelative: ruta, sha256: 'c'.repeat(64),
          sizeBytes: PNG.length, mimeType: 'image/jpeg', pinned: false, capturedAt: capturadaEn,
        }),
      ],
    }, tecnico);
    expect(sync.status).toBe(201);
    expect(sync.body.procesadas).toHaveLength(3);
    const cierre = await http.post(`/operaciones/inspecciones/${inspeccionId}/cerrar`, {
      consumos: [{ insumoId: escenario.insumoId, dosisAplicada: '5 ml/L', lote: 'L-1', cantidadUtilizada: 1.5 }],
      equiposIds: [escenario.equipoId],
      personalDetalle: [personal],
    }, tecnico);
    expect(cierre.status).toBe(201);
    const { rows: [documento] } = await t.db.query('SELECT id, estado, pdf_estado FROM documentos WHERE inspeccion_id = $1', [inspeccionId]);
    expect(documento).toMatchObject({ estado: 'ENVIADO_A_REVISION', pdf_estado: null });
    const base = `/documentos/${documento.id}`;
    const archivo = `${base}/evidencias/${fileId}/archivo`;
    expect((await http.get(`${base}/contenido`, tecnico)).status).toBe(403);
    expect((await http.get(archivo, tecnico)).status).toBe(403);
    expect((await api(t.baseUrl, null).get(`${base}/contenido`)).status).toBe(401);

    const res = await http.get(`${base}/contenido`, supervisor);
    expect(res.status).toBe(200);
    const vista = ContenidoInformeSchema.parse(res.body);
    expect(vista.servicio).toMatchObject({ tipo: 'DRT', areas: 'Almacén', areaTratadaM2: 120 });
    expect(vista.personal).toEqual([{ nombre: personal.nombre, cargo: personal.cargo }]);
    expect(vista.insumos[0]).toMatchObject({ nombre: escenario.insumoOriginal.nombreComercial, cantidad: 1.5, unidad: 'L' });
    expect(vista.drt?.estaciones[0]).toMatchObject({ numero: 1, estado: 'SIN_ACTIVIDAD', consumoGramos: 0 });
    expect(vista.imagenes).toMatchObject([{ id: fileId, pendiente: true }, { id: 'firma-tecnico', tipo: 'SIGNATURE' }]);
    expect(res.text).not.toMatch(/dni|12345678|storageKey|data:image/i);

    expect((await http.get(archivo, supervisor)).status).toBe(404);
    await t.almacen.guardar(clave, PNG);
    const imagen = await fetch(`${t.baseUrl}/api${archivo}`, { headers: supervisor });
    expect(imagen.status).toBe(200);
    expect(imagen.headers.get('content-type')).toBe('image/png');
    expect(imagen.headers.get('x-content-type-options')).toBe('nosniff');
    expect(imagen.headers.get('cache-control')).toContain('private');
    expect(Buffer.from(await imagen.arrayBuffer())).toEqual(PNG);
    const firma = await fetch(`${t.baseUrl}/api${base}/evidencias/firma-tecnico/archivo`, { headers: supervisor });
    expect(firma.status).toBe(200);
    expect(Buffer.from(await firma.arrayBuffer())).toEqual(PNG);

    const ajeno = await crearEscenario(http);
    const tecnicoAjeno = autorizacion('TECNICO_OPERADOR', { id: ajeno.tecnicoId });
    const otra = await http.post('/operaciones/inspecciones', { servicioId: ajeno.servicioId }, tecnicoAjeno);
    expect(otra.status).toBe(201);
    expect((await http.post(`/operaciones/inspecciones/${otra.body.id}/cerrar`, { consumos: [] }, tecnicoAjeno)).status).toBe(201);
    const { rows: [otro] } = await t.db.query('SELECT id FROM documentos WHERE inspeccion_id = $1', [otra.body.id]);
    expect((await http.get(`/documentos/${otro.id}/evidencias/${fileId}/archivo`, supervisor)).status).toBe(404);
  });

  it('responde 404 con un mensaje específico si el documento no tiene inspección', async () => {
    const http = api(t.baseUrl);
    const { clienteId, proyectoId } = await crearEscenario(http);
    const documento = await http.post('/documentos', { clienteId, proyectoId, tipo: 'INFORME' });
    expect(documento.status).toBe(201);
    const res = await http.get(`/documentos/${documento.body.id}/contenido`);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('El documento no tiene una inspección vinculada');
  });
});
