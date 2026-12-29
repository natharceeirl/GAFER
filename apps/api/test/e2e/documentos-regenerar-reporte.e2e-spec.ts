/**
 * documentos-regenerar-reporte.e2e-spec.ts
 * Spec §4: el Administrador o el Supervisor corrige el Reporte de Inspección de Roedores antes de aprobarlo. Tras
 * corregir las estaciones de la visita en el mapa murino, regenera el MISMO reporte con los datos actuales (migración
 * 036): sin anularlo, sin otro documento y sin tocar su numeración. Contra la aplicación real y PostgreSQL.
 */
import { randomUUID } from 'crypto';
import { leerMigraciones } from '../../src/database/migrator';
import { GenerarVistaPreviaUseCase } from '../../src/documentos/application/generar-vista-previa.usecase';
import { DOCUMENTO_REPOSITORY, DocumentoRepository } from '../../src/documentos/domain/ports/documento.repository';
import { DOCUMENTO_PDF_DATOS, DocumentoPdfDatosPort } from '../../src/documentos/domain/ports/pdf.ports';
import { createTestApp, TestApp } from '../support/app';
import { autorizacion, autorizacionDePersonal } from '../support/auth';
import { resetDb } from '../support/db';
import { api, Api, crearEscenario, Escenario } from '../support/fixtures';

const MOTIVO_REGENERACION = 'Reporte regenerado con los datos actuales del mapa murino';

const estacion = (estacionId: string, numero: number, huboConsumo: boolean | null) => ({
  estacionId,
  numero,
  tipoEstacion: 'CEBO_RATICIDA',
  posicion: { x: 64 * numero, y: 64 },
  instalada: huboConsumo === null,
  reubicada: false,
  inspeccion:
    huboConsumo === null
      ? null
      : {
          tipoCebo: 'Bloque',
          cantidadGramos: 20,
          lote: 'L-1',
          vencimiento: '2027-01-01',
          huboConsumo,
          ...(huboConsumo ? { porcentajeConsumo: 50 } : { estadoFisico: 'BUENAS_CONDICIONES' }),
        },
});

describe('Regenerar el reporte de roedores antes de aprobarlo (spec §4)', () => {
  let t: TestApp;
  let http: Api;
  let esc: Escenario;
  let supervisor: Record<string, string>;
  let admin: Record<string, string>;
  let planoId: string;
  let visitaId: string;
  const A = randomUUID();
  const B = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    http = api(t.baseUrl);
  });

  beforeEach(async () => {
    await resetDb(t.db);
    esc = await crearEscenario(http);
    supervisor = await autorizacionDePersonal(t.db, 'SUPERVISOR', 'SUP.REG');
    admin = await autorizacionDePersonal(t.db, 'ADMINISTRADOR', 'ADM.REG');
    t.colaVistaPrevia.vaciar();
    t.almacenVistaPrevia.vaciar();
  });

  afterAll(async () => {
    await t.close();
  });

  async function crearVisita(fecha: string): Promise<string> {
    const { rows } = await t.db.query(
      `INSERT INTO visitas (cliente_id, proyecto_id, servicio_id, fecha, hora) VALUES ($1, $2, $3, $4, '08:00') RETURNING id`,
      [esc.clienteId, esc.proyectoId, esc.servicioId, fecha],
    );
    return rows[0].id as string;
  }

  const registrar = async (visita: string, estaciones: object[]) => {
    const res = await http.put(`/mapa-murino/planos/${planoId}/visitas/${visita}`, { estaciones }, autorizacion('SUPERVISOR'));
    expect(res.status).toBe(200);
  };

  /** Instalación y una inspección (la estación B, sin consumo); el reporte se toma al cierre de la inspección. */
  async function reporteEnRevision(opciones: { incluirAura?: boolean } = {}): Promise<string> {
    const plano = await http.post(`/mapa-murino/proyectos/${esc.proyectoId}/planos`, {
      nombre: 'Planta baja',
      puntos: [{ x: 0, y: 0 }, { x: 320, y: 0 }, { x: 320, y: 256 }, { x: 0, y: 256 }],
      cerrado: true,
    });
    expect(plano.status).toBe(201);
    planoId = plano.body.id;
    const instalacion = await crearVisita('2026-12-01');
    visitaId = await crearVisita('2026-12-08');
    await registrar(instalacion, [estacion(A, 1, null), estacion(B, 2, null)]);
    await registrar(visitaId, [estacion(A, 1, true), estacion(B, 2, false)]);
    const res = await http.post('/documentos/reportes-roedores', { proyectoId: esc.proyectoId, visitaId, ...opciones }, supervisor);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  const regenerar = (id: string, quien: Record<string, string> = supervisor) => http.post(`/documentos/${id}/regenerar-reporte`, {}, quien);
  const transicion = (id: string, nuevoEstado: string, motivo?: string) =>
    http.post(`/documentos/${id}/transicion`, { nuevoEstado, ...(motivo ? { motivo } : {}) }, supervisor);
  const estadosVisita = async (id: string) =>
    (await t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS).cargar(id))?.reporteRoedores?.planos[0].estaciones.map(
      (e) => e.estacion.estadoVisita,
    );

  it('la migración 036 es idempotente y existe en la lista', async () => {
    const migraciones = await leerMigraciones('up');
    expect(migraciones.map((m) => m.nombre)).toContain('036_reportes_roedores_versiones.up.sql');
    for (let vuelta = 0; vuelta < 2; vuelta++) for (const m of migraciones) await t.db.query(m.sql);
  });

  it('su contenido se lee como el de un informe y sigue a cada actualización; un técnico no lo ve', async () => {
    const id = await reporteEnRevision();
    const leer = (quien = supervisor) => http.get(`/documentos/${id}/contenido-reporte`, quien);
    const estados = (cuerpo: any) => cuerpo.planos[0].estaciones.map((e: any) => e.estacion.estadoVisita);
    const res = await leer();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ fechaVisita: '2026-12-08', planos: [{ nombre: 'Planta baja' }], visita: null, accionesPendientes: [] });
    expect(res.body.planos[0].puntos).toBeUndefined();
    expect(estados(res.body)).toEqual(['CON_ACTIVIDAD', 'SIN_ACTIVIDAD']);
    await registrar(visitaId, [estacion(A, 1, true), estacion(B, 2, true)]);
    expect(estados((await leer()).body)).toEqual(['CON_ACTIVIDAD', 'SIN_ACTIVIDAD']);
    expect((await regenerar(id)).status).toBe(200);
    expect(estados((await leer(admin)).body)).toEqual(['CON_ACTIVIDAD', 'CON_ACTIVIDAD']);
    expect((await leer(autorizacion('TECNICO_OPERADOR'))).status).toBe(403);
    expect((await http.get(`/documentos/${randomUUID()}/contenido-reporte`, supervisor)).status).toBe(404);
  });

  it('toma la estación corregida en el mapa murino, en el mismo documento y sin número, conservando el congelado anterior', async () => {
    const id = await reporteEnRevision({ incluirAura: false });
    expect(await estadosVisita(id)).toEqual(['CON_ACTIVIDAD', 'SIN_ACTIVIDAD']);
    const original = (await t.db.query('SELECT datos FROM reportes_roedores WHERE documento_id = $1', [id])).rows[0].datos;

    // El Supervisor corrige la visita: la estación B sí tuvo consumo.
    await registrar(visitaId, [estacion(A, 1, true), estacion(B, 2, true)]);
    expect(await estadosVisita(id)).toEqual(['CON_ACTIVIDAD', 'SIN_ACTIVIDAD']);

    const res = await regenerar(id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, estado: 'ENVIADO_A_REVISION', codigo: null, version: 2, visitaId, fechaVisita: '2026-12-08' });

    expect(await estadosVisita(id)).toEqual(['CON_ACTIVIDAD', 'CON_ACTIVIDAD']);
    // Misma presentación que al crearlo; el congelado de la creación sigue intacto.
    const versiones = await t.db.query('SELECT version, actor_usuario, datos FROM reportes_roedores_versiones WHERE documento_id = $1', [id]);
    expect(versiones.rows).toHaveLength(1);
    expect(versiones.rows[0]).toMatchObject({ version: 2, actor_usuario: 'SUP.REG' });
    expect(versiones.rows[0].datos.presentacion).toEqual({ marcador: 'TIPO_Y_ESTADO', aura: false });
    expect((await t.db.query('SELECT datos FROM reportes_roedores WHERE documento_id = $1', [id])).rows[0].datos).toEqual(original);
    // Un solo documento, sin número.
    const docs = await t.db.query(`SELECT id, codigo, numero_correlativo FROM documentos WHERE tipo = 'REPORTE'`);
    expect(docs.rows).toEqual([{ id, codigo: null, numero_correlativo: null }]);

    // El Administrador también puede; la versión sigue subiendo.
    expect((await regenerar(id, admin)).body.version).toBe(3);
  });

  it('las versiones congeladas no se modifican ni se borran, y la base no admite una nueva si el reporte está aprobado', async () => {
    const id = await reporteEnRevision();
    expect((await regenerar(id)).status).toBe(200);
    await expect(t.db.query(`UPDATE reportes_roedores_versiones SET datos = '{}'::jsonb WHERE documento_id = $1`, [id])).rejects.toThrow(/no se modifican/);
    await expect(t.db.query('DELETE FROM reportes_roedores_versiones WHERE documento_id = $1', [id])).rejects.toThrow(/no se modifican/);

    expect((await transicion(id, 'APROBADO')).status).toBe(201);
    await expect(
      t.db.query(`INSERT INTO reportes_roedores_versiones (documento_id, version, datos, actor_usuario) VALUES ($1, 9, '{}'::jsonb, 'X')`, [id]),
    ).rejects.toThrow(/solo se regenera en revisión u observado/);
  });

  it('deja la regeneración en el historial y en la auditoría', async () => {
    const id = await reporteEnRevision();
    await registrar(visitaId, [estacion(A, 1, true), estacion(B, 2, true)]);
    expect((await regenerar(id)).status).toBe(200);

    const detalle = (await http.get(`/documentos/${id}`, supervisor)).body;
    expect(detalle.transiciones.at(-1)).toMatchObject({
      estadoAnterior: 'ENVIADO_A_REVISION',
      estadoNuevo: 'ENVIADO_A_REVISION',
      actorUsuario: 'SUP.REG',
      motivo: MOTIVO_REGENERACION,
    });
    const auditoria = await t.db.query(
      `SELECT actor_usuario, payload_anterior, payload_nuevo FROM auditoria_eventos WHERE entidad_id = $1 AND accion = 'REGENERAR_REPORTE'`,
      [id],
    );
    expect(auditoria.rows).toEqual([
      {
        actor_usuario: 'SUP.REG',
        payload_anterior: { version: 1, proyectoId: esc.proyectoId, visitaId, planos: 1, estaciones: 2 },
        payload_nuevo: { version: 2, estado: 'ENVIADO_A_REVISION', proyectoId: esc.proyectoId, visitaId, planos: 1, estaciones: 2 },
      },
    ]);
  });

  it('el borrador pedido antes de regenerar ya no se entrega (409) y se borra', async () => {
    const id = await reporteEnRevision();
    const pedido = await http.post(`/documentos/${id}/vista-previa`, {}, supervisor);
    expect(pedido.status).toBe(202);
    const trabajo = t.colaVistaPrevia.trabajos[0];
    // Hace lo que el worker: dibuja el borrador de esa revisión.
    await new GenerarVistaPreviaUseCase(
      t.app.get<DocumentoRepository>(DOCUMENTO_REPOSITORY),
      t.app.get<DocumentoPdfDatosPort>(DOCUMENTO_PDF_DATOS),
      { renderizar: async () => Buffer.from('%PDF-1.4\n% BORRADOR\n') },
      t.almacenVistaPrevia,
    ).ejecutar(trabajo);
    t.colaVistaPrevia.terminar(trabajo.solicitudId, 'LISTA');
    expect(t.almacenVistaPrevia.claves()).toHaveLength(1);

    expect((await regenerar(id)).status).toBe(200);

    expect(t.almacenVistaPrevia.claves()).toEqual([]);
    const archivo = await fetch(`${t.baseUrl}/api/documentos/${id}/vista-previa/${trabajo.solicitudId}/pdf`, { headers: supervisor });
    expect(archivo.status).toBe(409);
    // Un pedido nuevo sí vale para la revisión actual.
    expect((await http.post(`/documentos/${id}/vista-previa`, {}, supervisor)).status).toBe(202);
  });

  it('un reporte observado vuelve a revisión al regenerarlo y al aprobarlo recibe su número', async () => {
    const id = await reporteEnRevision();
    expect((await transicion(id, 'OBSERVADO', 'La estación 2 sí tuvo consumo')).status).toBe(201);

    const res = await regenerar(id);
    expect(res.status).toBe(200);
    expect(res.body.estado).toBe('ENVIADO_A_REVISION');

    const aprobado = await transicion(id, 'APROBADO');
    expect(aprobado.body).toMatchObject({ estado: 'APROBADO', numeroCorrelativo: 1 });
  });

  it('un reporte aprobado no se regenera (409, hay que reabrirlo primero) y conserva sus datos y su número', async () => {
    const id = await reporteEnRevision();
    expect((await transicion(id, 'APROBADO')).status).toBe(201);
    await registrar(visitaId, [estacion(A, 1, true), estacion(B, 2, true)]);

    const res = await regenerar(id);
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('reabrirlo primero');
    expect(await estadosVisita(id)).toEqual(['CON_ACTIVIDAD', 'SIN_ACTIVIDAD']);
    expect((await t.db.query('SELECT count(*)::int AS n FROM reportes_roedores_versiones')).rows[0].n).toBe(0);
    const doc = (await t.db.query('SELECT estado, numero_correlativo FROM documentos WHERE id = $1', [id])).rows[0];
    expect(doc).toEqual({ estado: 'APROBADO', numero_correlativo: 1 });
    expect((await t.db.query(`SELECT count(*)::int AS n FROM auditoria_eventos WHERE accion = 'REGENERAR_REPORTE'`)).rows[0].n).toBe(0);
  });

  it('el Técnico no puede (403); un informe no se regenera (409); un documento inexistente, 404', async () => {
    const id = await reporteEnRevision();
    expect((await regenerar(id, autorizacion('TECNICO_OPERADOR'))).status).toBe(403);

    const informe = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'INFORME', proyectoId: esc.proyectoId }, supervisor);
    for (const estado of ['CERRADO', 'ENVIADO_A_REVISION']) expect((await transicion(informe.body.id, estado)).status).toBe(201);
    const res = await regenerar(informe.body.id);
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('Solo se puede regenerar un Reporte de Inspección de Roedores');

    expect((await regenerar(randomUUID())).status).toBe(404);
  });

  it('el detalle del reporte en revisión dice dónde corregirlo: la visita del mapa y el informe de esa visita', async () => {
    const inspeccionId = randomUUID();
    const id = await reporteEnRevision();
    // Sin inspección en la visita aún: no hay informe.
    expect((await http.get(`/documentos/${id}`, supervisor)).body.correccionReporte).toEqual({
      proyectoId: esc.proyectoId,
      visitaId,
      fechaVisita: '2026-12-08',
      informeVisita: null,
    });

    await t.db.query(
      `INSERT INTO inspecciones (id, servicio_id, visita_id, codigo_inspeccion, estado, fecha_ejecucion, hora_inicio, hora_fin, tecnicos_participantes, snapshot_catalogos)
       VALUES ($1, $2, $3, $4, 'CERRADO', '2026-12-08', '09:15', '10:40', '[]', '{}')`,
      [inspeccionId, esc.servicioId, visitaId, `INS-${inspeccionId.slice(0, 8)}`],
    );
    const informe = await http.post('/documentos', { clienteId: esc.clienteId, tipo: 'INFORME', proyectoId: esc.proyectoId, inspeccionId }, supervisor);
    expect(informe.status).toBe(201);
    // Regenerar vuelve a congelar también la inspección de la visita (como al crearlo).
    expect((await regenerar(id)).status).toBe(200);

    const detalle = (await http.get(`/documentos/${id}`, supervisor)).body;
    expect(detalle.correccionReporte.informeVisita).toEqual({ id: informe.body.id, codigo: null, estado: 'BORRADOR' });

    expect((await transicion(id, 'APROBADO')).status).toBe(201);
    expect((await http.get(`/documentos/${id}`, supervisor)).body.correccionReporte).toBeUndefined();
  });
});
